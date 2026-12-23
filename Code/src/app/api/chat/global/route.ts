import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyJwt } from "@/lib/auth";
import { getAiSettingsForUser, streamChatCompletion } from "@/lib/ai";
import { retrieveGlobalDocumentContext } from "@/lib/pdf-processing";
import { buildGlobalChatMessages } from "@/lib/pdf-chat";
import { tryAcquireLlmSlot, releaseLlmSlot } from "@/lib/llm-concurrency";
import { generateDocumentStatsReport } from "@/lib/document-stats";
import {
  prepareSemanticCacheContext,
  lookupSemanticCache,
  storeSemanticCache,
  streamCachedAnswer,
} from "@/lib/semantic-cache";
import { generateChatTitle } from "@/lib/chat-title";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get("auth_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const payload = await verifyJwt(token);
    if (!payload?.id) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get("sessionId");

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required." }, { status: 400 });
    }

    const chatSession = await prisma.chatSession.findFirst({
      where: {
        id: sessionId,
        entityType: "GLOBAL",
        entityId: payload.id,
      },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!chatSession) {
      return NextResponse.json({ error: "Session not found." }, { status: 404 });
    }

    return NextResponse.json({
      session: {
        id: chatSession.id,
        title: chatSession.title,
        createdAt: chatSession.createdAt,
        updatedAt: chatSession.updatedAt,
      },
      messages: chatSession.messages,
    });
  } catch (error) {
    console.error("Failed to fetch global chat history:", error);
    return NextResponse.json({ error: "Failed to fetch chat history." }, { status: 500 });
  }
}

function isLibraryStatsQuery(query: string): boolean {
  const q = query.toLowerCase().trim();
  const patterns = [
    /\b(db|database|system|repository|library)\s+(stats|statistics|metrics|count|summary|status|overview)\b/,
    /\bhow many\b.*\b(pdfs?|files?|documents?|records?)\b.*\b(db|database|system|repository|library|uploaded)\b/,
    /\b(total|count of)\b.*\b(pdfs?|files?|documents?|records?)\b.*\b(db|database|system|repository|library)\b/,
    /\b(pdfs?|files?|documents?)\s+in\s+(the\s+)?(db|database|system|repository|library)\b/,
  ];
  return patterns.some((p) => p.test(q));
}

export async function POST(request: NextRequest) {
  let slotReleased = false;
  try {
    const token = request.cookies.get("auth_token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const payload = await verifyJwt(token);
    if (!payload?.id) {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const userMessageText = typeof body?.message === "string" ? body.message.trim() : "";

    if (!userMessageText) {
      return NextResponse.json({ error: "Message content cannot be empty." }, { status: 400 });
    }

    const requestedSessionId = typeof body?.sessionId === "string" ? body.sessionId : null;

    let chatSession = requestedSessionId
      ? await prisma.chatSession.findFirst({
          where: {
            id: requestedSessionId,
            entityType: "GLOBAL",
            entityId: payload.id,
          },
        })
      : null;

    if (!chatSession) {
      chatSession = await prisma.chatSession.create({
        data: {
          entityType: "GLOBAL",
          entityId: payload.id,
          title: generateChatTitle(userMessageText),
        },
      });
    } else if (chatSession.title === "New Chat" || !chatSession.title) {
      const derivedTitle = generateChatTitle(userMessageText);
      await prisma.chatSession.update({
        where: { id: chatSession.id },
        data: { title: derivedTitle },
      });
      chatSession.title = derivedTitle;
    }

    await prisma.chatMessage.create({
      data: {
        sessionId: chatSession.id,
        role: "user",
        content: userMessageText,
        sources: [],
      },
    });

    // Handle /stats slash command & library analytics queries directly for instant, accurate reporting
    const isStatsSlash =
      /^\/?(doc stats|pdf stats|library stats|document stats|stats)$/i.test(
        userMessageText.trim()
      ) || isLibraryStatsQuery(userMessageText);

    if (isStatsSlash) {
      const userRecord = await prisma.user.findUnique({
        where: { id: payload.id },
        select: { fullName: true, email: true },
      });

      const { markdown: statsReport } = await generateDocumentStatsReport({
        userId: payload.id,
        role: payload.role as "admin" | "user",
        userName: userRecord?.fullName,
        userEmail: payload.email,
      });

      const nextTitle =
        chatSession.title === "New Chat" ? "PDF Library Analytics" : chatSession.title;

      await prisma.chatMessage.create({
        data: {
          sessionId: chatSession.id,
          role: "assistant",
          content: statsReport,
          sources: [],
        },
      });

      await prisma.chatSession.update({
        where: { id: chatSession.id },
        data: { updatedAt: new Date(), title: nextTitle },
      });

      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(statsReport));
            controller.close();
          },
        }),
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache",
            "X-Session-Id": chatSession.id,
            "X-Session-Title": encodeURIComponent(nextTitle),
          },
        }
      );
    }

    const settings = await getAiSettingsForUser(payload.id);

    // Semantic cache lookup (before acquiring LLM slot)
    const recentMessagesForCache = await prisma.chatMessage.findMany({
      where: { sessionId: chatSession.id },
      orderBy: { createdAt: "asc" },
      take: 10,
      select: { role: true, content: true },
    });
    const priorTurns = Math.max(0, recentMessagesForCache.length - 1);

    let questionEmbedding: number[] | null = null;
    let docFingerprint: string | null = null;
    let cacheHit = null;

    try {
      const prepared = await prepareSemanticCacheContext(
        userMessageText,
        "GLOBAL",
        payload.id,
        settings
      );
      questionEmbedding = prepared.embedding;
      docFingerprint = prepared.docFingerprint;
      cacheHit = await lookupSemanticCache(
        userMessageText,
        questionEmbedding,
        "GLOBAL",
        payload.id,
        docFingerprint,
        settings,
        priorTurns
      );
    } catch {
      // Cache lookup failure should not block live generation
    }

    if (cacheHit) {
      await prisma.chatMessage.create({
        data: {
          sessionId: chatSession.id,
          role: "assistant",
          content: cacheHit.answerText,
          sources: [...cacheHit.sourcePages, "__CACHED__"],
        },
      });
      await prisma.chatSession.update({
        where: { id: chatSession.id },
        data: { updatedAt: new Date() },
      });

      const encoder = new TextEncoder();
      const cachedAnswer = cacheHit.answerText;
      const cachedSources = cacheHit.sourcePages;
      return new Response(
        new ReadableStream({
          start(controller) {
            streamCachedAnswer(cachedAnswer, controller, encoder);
            if (cachedSources.length > 0 && !cachedAnswer.includes("[[SOURCES:")) {
              controller.enqueue(
                encoder.encode(`\n\n[[SOURCES:${cachedSources.join(",")}]]`)
              );
            }
            controller.close();
          },
        }),
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache",
            "X-Session-Id": chatSession.id,
            "X-Session-Title": encodeURIComponent(chatSession.title || "New Chat"),
            "X-Cache": "HIT",
            "Access-Control-Expose-Headers": "X-Cache, X-Session-Id, X-Session-Title",
          },
        }
      );
    }

    if (!tryAcquireLlmSlot()) {
      return NextResponse.json(
        { error: "We're facing heavy traffic right now. Please try again in a little while." },
        { status: 429 }
      );
    }
    slotReleased = false;

    const { contextText, sourceFiles, filesInventory, totalAccessibleCount } =
      await retrieveGlobalDocumentContext(payload.id, payload.role, userMessageText, settings);

    if (totalAccessibleCount === 0) {
      if (!slotReleased) {
        releaseLlmSlot();
        slotReleased = true;
      }

      const zeroReply =
        "There are currently **0 indexed PDF documents** available in your library. Upload a PDF document and wait for processing to complete to start chatting across your library.";

      await prisma.chatMessage.create({
        data: {
          sessionId: chatSession.id,
          role: "assistant",
          content: zeroReply,
          sources: [],
        },
      });

      await prisma.chatSession.update({
        where: { id: chatSession.id },
        data: { updatedAt: new Date() },
      });

      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(zeroReply));
            controller.close();
          },
        }),
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache",
            "X-Session-Id": chatSession.id,
          },
        }
      );
    }

    if (contextText === "" && filesInventory.length === 0) {
      if (!slotReleased) {
        releaseLlmSlot();
        slotReleased = true;
      }

      const zeroMatchReply =
        "No matching PDF documents were found in your accessible library for this query.";

      await prisma.chatMessage.create({
        data: {
          sessionId: chatSession.id,
          role: "assistant",
          content: zeroMatchReply,
          sources: [],
        },
      });

      await prisma.chatSession.update({
        where: { id: chatSession.id },
        data: { updatedAt: new Date() },
      });

      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(zeroMatchReply));
            controller.close();
          },
        }),
        {
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-cache",
            "X-Session-Id": chatSession.id,
          },
        }
      );
    }

    const chatMessages = buildGlobalChatMessages(
      totalAccessibleCount,
      filesInventory,
      contextText,
      userMessageText,
      recentMessagesForCache,
      payload.role === "admin"
    );

    const encoder = new TextEncoder();
    const abortController = new AbortController();
    let isCancelled = false;

    const handleAbort = () => {
      isCancelled = true;
      if (!abortController.signal.aborted) {
        abortController.abort();
      }
      if (!slotReleased) {
        releaseLlmSlot();
        slotReleased = true;
      }
    };

    if (request.signal.aborted) {
      handleAbort();
    } else {
      request.signal.addEventListener("abort", handleAbort);
    }

    const stream = new ReadableStream({
      async start(controller) {
        let fullAssistantReply = "";

        try {
          const completionStream = streamChatCompletion(chatMessages, settings, abortController.signal);

          for await (const chunk of completionStream) {
            if (isCancelled || abortController.signal.aborted) break;
            fullAssistantReply += chunk;
            try {
              controller.enqueue(encoder.encode(chunk));
            } catch {
              isCancelled = true;
              abortController.abort();
              break;
            }
          }

          if (isCancelled || abortController.signal.aborted) {
            if (fullAssistantReply && !fullAssistantReply.endsWith("*[Response terminated by user]*")) {
              fullAssistantReply += "\n\n*[Response terminated by user]*";
            }
          }

          if (chatSession?.id && fullAssistantReply) {
            const replyLower = fullAssistantReply.toLowerCase();
            const relevantSources: string[] = [];
            const seenKey = new Set<string>();

            // 1. Save cited pages from retrieved sourceFiles
            for (const s of sourceFiles) {
              const fileName = s.name.toLowerCase();
              const baseName = fileName.replace(/\.pdf$/i, "");
              if (replyLower.includes(fileName) || replyLower.includes(baseName)) {
                const key = `${s.id}|${s.pageNumber}`;
                if (!seenKey.has(key)) {
                  relevantSources.push(`${s.id}|${s.name}|${s.pageNumber}`);
                  seenKey.add(key);
                }
              }
            }

            // 2. Also include inventory documents mentioned by name, title, or reference number
            const citedFileIds = new Set(relevantSources.map((r) => r.split("|")[0]));
            for (const file of filesInventory) {
              if (!file.id || citedFileIds.has(file.id)) continue;
              const fileName = file.fileName.toLowerCase();
              const baseName = fileName.replace(/\.pdf$/i, "");
              const refNum = file.referenceNumber?.toLowerCase();
              const title = file.title?.toLowerCase();
              const isMentioned =
                replyLower.includes(fileName) ||
                (baseName.length >= 4 && replyLower.includes(baseName)) ||
                (refNum && refNum.length >= 4 && replyLower.includes(refNum)) ||
                (title && title.length >= 8 && replyLower.includes(title));

              if (isMentioned) {
                relevantSources.push(`${file.id}|${file.fileName}|1`);
                citedFileIds.add(file.id);
              }
            }

            await prisma.chatMessage.create({
              data: {
                sessionId: chatSession.id,
                role: "assistant",
                content: fullAssistantReply,
                sources: relevantSources,
              },
            });

            await prisma.chatSession.update({
              where: { id: chatSession.id },
              data: { updatedAt: new Date() },
            });

            if (!isCancelled && questionEmbedding && docFingerprint) {
              storeSemanticCache(
                userMessageText,
                questionEmbedding,
                fullAssistantReply,
                relevantSources,
                "GLOBAL",
                payload.id,
                docFingerprint,
                settings
              ).catch(() => {});
            }
          }

          if (!isCancelled) {
            try {
              controller.close();
            } catch {
              // Stream already closed
            }
          }
        } catch (streamError: unknown) {
          const isAbort =
            isCancelled ||
            abortController.signal.aborted ||
            (streamError instanceof Error && streamError.name === "AbortError");
          if (isAbort) {
            console.log("Global chat stream cancelled/aborted by client.");
          } else {
            console.error("Global chat stream error:", streamError);
            if (!isCancelled) {
              try {
                controller.error(streamError);
              } catch {
                // Stream already closed
              }
            }
          }
        } finally {
          request.signal.removeEventListener("abort", handleAbort);
          if (!slotReleased) {
            releaseLlmSlot();
            slotReleased = true;
          }
        }
      },
      cancel() {
        handleAbort();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "X-Session-Id": chatSession.id,
        "X-Session-Title": encodeURIComponent(chatSession.title || "New Chat"),
      },
    });
  } catch (error) {
    if (!slotReleased) {
      releaseLlmSlot();
    }
    console.error("Global chat error:", error);
    return NextResponse.json({ error: "Failed to process global chat message." }, { status: 500 });
  }
}
