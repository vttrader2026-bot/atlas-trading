// ATLAS-GUIDE-v1: the optional video `topic` ("platform" = how to use Atlas, "education" = crypto knowledge) and `tool` fields.
// Real admin routes, store and public loader; only Clerk and Upstash are fakes. Existing records must keep working unchanged.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ userId: "owner-1" as string | null, hashes: {} as Record<string, Record<string, unknown>>, kv: {} as Record<string, unknown>, lists: {} as Record<string, unknown[]> }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: h.userId }) }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async hgetall(k: string) { const v = h.hashes[k]; return v && Object.keys(v).length ? structuredClone(v) : null; }
    async hget(k: string, f: string) { return structuredClone(h.hashes[k]?.[f] ?? null); }
    async hset(k: string, o: Record<string, unknown>) { h.hashes[k] = { ...(h.hashes[k] ?? {}), ...structuredClone(o) }; return Object.keys(o).length; }
    async hsetnx(k: string, f: string, v: unknown) { if (h.hashes[k] && f in h.hashes[k]) return 0; (h.hashes[k] ??= {})[f] = structuredClone(v); return 1; }
    async hdel(k: string, f: string) { if (h.hashes[k] && f in h.hashes[k]) { delete h.hashes[k][f]; return 1; } return 0; }
    async get(k: string) { return structuredClone(h.kv[k] ?? null); }
    async set(k: string, v: unknown) { h.kv[k] = v; return "OK"; }
    async lpush(k: string, v: unknown) { (h.lists[k] ??= []).unshift(structuredClone(v)); return 1; }
    async ltrim() { return "OK"; }
  },
}));

import { GET as listGET, POST as createPOST } from "@/app/api/admin/videos/route";
import { PATCH as videoPATCH } from "@/app/api/admin/videos/[id]/route";
import { POST as reorderPOST } from "@/app/api/admin/videos/reorder/route";
import { loadPublished, normalizeRecord, parseVideoFields, toPublic, VIDEOS_KEY } from "@/lib/videoStore";
import { VIDEO_TOOLS, VIDEO_TOPICS } from "@/lib/videos";

const A = "aaaaaaaaaaa", B = "bbbbbbbbbbb", SEED = "49OpWJEADlI";
const HOST = "https://www.atlastrading.app";
const jreq = (method: string, url: string, body?: unknown) =>
  new Request(`${HOST}${url}`, { method, headers: { "content-type": "application/json", host: "www.atlastrading.app" }, body: body === undefined ? undefined : JSON.stringify(body) });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const form = (over: Record<string, unknown> = {}) => ({ url: `https://youtu.be/${A}`, titleEn: "Hello", descriptionEn: "Desc", category: "tutorials", date: "2026-11-18", status: "published", ...over });
type Row = { id: string; status: string; topic: string | null; tool: string | null };
const list = async () => ((await (await listGET()).json()) as { videos: Row[] }).videos;
const row = async (id: string) => (await list()).find((v) => v.id === id)!;

beforeEach(() => {
  h.userId = "owner-1"; h.hashes = {}; h.kv = {}; h.lists = {};
  process.env.OWNER_CLERK_USER_ID = "owner-1";
  process.env.UPSTASH_REDIS_REST_URL = "https://fake.upstash.io"; process.env.UPSTASH_REDIS_REST_TOKEN = "t";
});

describe("the allowed values", () => {
  it("topic is platform or education; tools are the real Atlas tools", () => {
    expect([...VIDEO_TOPICS]).toEqual(["platform", "education"]);
    expect([...VIDEO_TOOLS]).toEqual(["radar", "market-intelligence", "analyzer", "trade-plan", "risk", "journal", "watchlist", "trade-feed", "investor"]);
  });
});

describe("parseVideoFields", () => {
  const ok = (body: Record<string, unknown>, partial = false) => { const r = parseVideoFields({ titleEn: "T", status: "draft", ...body }, partial); if (!r.ok) throw new Error(r.error); return r.value; };
  it("empty or missing means not classified", () => {
    for (const b of [{}, { topic: "", tool: "" }, { topic: null, tool: null }]) { const v = ok(b); expect(v.topic).toBeNull(); expect(v.tool).toBeNull(); }
  });
  it("accepts a platform tutorial with a tool, and education without one", () => {
    expect(ok({ topic: "platform", tool: "analyzer" })).toMatchObject({ topic: "platform", tool: "analyzer" });
    expect(ok({ topic: "platform" })).toMatchObject({ topic: "platform", tool: null });
    expect(ok({ topic: "education" })).toMatchObject({ topic: "education", tool: null });
  });
  it("rejects unknown values and a tool on anything but a platform tutorial", () => {
    expect(parseVideoFields({ titleEn: "T", status: "draft", topic: "gossip" }).ok).toBe(false);
    expect(parseVideoFields({ titleEn: "T", status: "draft", topic: "platform", tool: "futures" }).ok).toBe(false);
    expect(parseVideoFields({ titleEn: "T", status: "draft", topic: "education", tool: "radar" }).ok).toBe(false);
    expect(parseVideoFields({ titleEn: "T", status: "draft", tool: "radar" }).ok).toBe(false); // no topic = not a platform tutorial
  });
  it("partial updates only touch the fields that are present; moving away from platform clears the tool", () => {
    const v = parseVideoFields({ status: "published" }, true); expect(v.ok && "topic" in v.value).toBe(false); expect(v.ok && "tool" in v.value).toBe(false);
    expect(ok({ topic: "education" }, true)).toMatchObject({ topic: "education", tool: null });
  });
});

describe("existing records are preserved", () => {
  const old = { id: A, title: { en: "Old video" }, description: { en: "d" }, category: "tutorials", date: "2026-11-18", status: "published", position: 0, createdAt: 5, updatedAt: 5, publishedAt: 5 };
  it("a record saved before the fields existed reads as not classified, and its public shape is unchanged", () => {
    const rec = normalizeRecord(old)!;
    expect(rec.topic).toBeNull(); expect(rec.tool).toBeNull();
    expect(Object.keys(toPublic(rec)).sort()).toEqual(["category", "date", "description", "id", "publishedAt", "title"]);
  });
  it("unknown or inconsistent stored values are ignored, never shown", () => {
    expect(normalizeRecord({ ...old, topic: "gossip", tool: "radar" })).toMatchObject({ topic: null, tool: null });
    expect(normalizeRecord({ ...old, topic: "education", tool: "radar" })).toMatchObject({ topic: "education", tool: null });
    expect(normalizeRecord({ ...old, topic: "platform", tool: "futures" })).toMatchObject({ topic: "platform", tool: null });
  });
  it("classified records expose topic (and tool for platform tutorials) publicly", () => {
    expect(toPublic(normalizeRecord({ ...old, topic: "platform", tool: "radar" })!)).toMatchObject({ topic: "platform", tool: "radar" });
    const edu = toPublic(normalizeRecord({ ...old, topic: "education" })!); expect(edu.topic).toBe("education"); expect("tool" in edu).toBe(false);
  });
  it("the seeded library and a video edited WITHOUT touching topic keep working", async () => {
    await createPOST(jreq("POST", "/api/admin/videos", form())); // first read seeds the legacy video
    const seed = await row(SEED); expect(seed).toBeTruthy(); expect(seed.topic).toBeNull();
    const before = JSON.stringify(h.hashes[VIDEOS_KEY]?.[SEED]);
    expect((await videoPATCH(jreq("PATCH", `/api/admin/videos/${SEED}`, { status: "published" }), ctx(SEED))).status).toBe(200);
    expect(JSON.parse(JSON.stringify(h.hashes[VIDEOS_KEY]![SEED]))).toMatchObject({ id: SEED, topic: null, tool: null });
    expect(before).toBeTruthy();
  });
});

describe("admin routes", () => {
  it("create with topic and tool; edit; clear", async () => {
    expect((await createPOST(jreq("POST", "/api/admin/videos", form({ topic: "platform", tool: "analyzer" })))).status).toBe(201);
    expect(await row(A)).toMatchObject({ topic: "platform", tool: "analyzer" });
    expect((await videoPATCH(jreq("PATCH", `/api/admin/videos/${A}`, { topic: "education", tool: "" }), ctx(A))).status).toBe(200);
    expect(await row(A)).toMatchObject({ topic: "education", tool: null });
    expect((await videoPATCH(jreq("PATCH", `/api/admin/videos/${A}`, { topic: "" }), ctx(A))).status).toBe(200);
    expect(await row(A)).toMatchObject({ topic: null, tool: null });
  });
  it("a tool-only edit on a non-platform video is dropped, an invalid value is a 400", async () => {
    await createPOST(jreq("POST", "/api/admin/videos", form({ topic: "education" })));
    expect((await videoPATCH(jreq("PATCH", `/api/admin/videos/${A}`, { tool: "radar" }), ctx(A))).status).toBe(200);
    expect((await row(A)).tool).toBeNull();
    expect((await videoPATCH(jreq("PATCH", `/api/admin/videos/${A}`, { topic: "nope" }), ctx(A))).status).toBe(400);
    expect((await createPOST(jreq("POST", "/api/admin/videos", form({ url: `https://youtu.be/${B}`, topic: "education", tool: "radar" })))).status).toBe(400);
  });
  it("only the owner can classify (same 404 as every admin route)", async () => {
    h.userId = "member-9";
    expect((await createPOST(jreq("POST", "/api/admin/videos", form({ topic: "platform" })))).status).toBe(404);
  });
  it("reordering keeps the classification", async () => {
    await createPOST(jreq("POST", "/api/admin/videos", form({ topic: "platform", tool: "risk" })));
    await createPOST(jreq("POST", "/api/admin/videos", form({ url: `https://youtu.be/${B}`, topic: "education" })));
    expect((await reorderPOST(jreq("POST", "/api/admin/videos/reorder", { id: B, direction: "down" }))).status).toBe(200);
    expect(await row(A)).toMatchObject({ topic: "platform", tool: "risk" });
    expect(await row(B)).toMatchObject({ topic: "education" });
  });
});

describe("public output", () => {
  it("drafts never reach the public loader, whatever their topic; published ones carry topic and tool", async () => {
    await createPOST(jreq("POST", "/api/admin/videos", form({ topic: "platform", tool: "radar", status: "draft" })));
    await createPOST(jreq("POST", "/api/admin/videos", form({ url: `https://youtu.be/${B}`, topic: "platform", tool: "analyzer", status: "published" })));
    const pub = await loadPublished();
    expect(pub.map((v) => v.id)).not.toContain(A);
    expect(pub.find((v) => v.id === B)).toMatchObject({ topic: "platform", tool: "analyzer" });
    for (const v of pub) expect(Object.keys(v)).not.toContain("status");
  });
});

describe("admin form wiring", () => {
  it("has the optional topic and tool selects, sends them, and disables the tool unless Atlas tutorial", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("components/admin/VideosPanel.tsx", "utf8");
    for (const s of ['id="vid-topic"', 'id="vid-tool"', 'disabled={form.topic !== "platform"}', "VIDEO_TOOLS", "VIDEO_TOPICS", 'topic: v.topic ?? ""', "Not classified"]) expect(src).toContain(s);
  });
});
