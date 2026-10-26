import "./load-env";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { signInSmokeUser } from "./smoke-auth";

// Signs in as the smoke-test user and loads every page, failing on crashes
// (streamed error digests), bounces to /login, or missing key content. Catches
// what typecheck and build can't: render-time errors on signed-in pages.
//
//   npm run smoke                                  against http://localhost:3000
//   npm run smoke -- https://ai-pt-theta.vercel.app against production
//
// Run `npm run smoke:seed` first (and after anything wipes the test data).

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * Markers Next leaves in the HTML when rendering failed. Streamed redirects and
 * notFound() use the same $RX / data-dgst channel with a "NEXT_" digest, so
 * those are excluded; a real error carries a numeric digest.
 */
const ERROR_MARKERS = [
  /data-dgst="(?!NEXT_)/,
  /\$RX\("[^"]*","(?!NEXT_)/,
  /couldn.t load/i,
  /Application error/i,
  /Internal Server Error/i,
];

type Check = { path: string; expect: string[]; signedOut?: boolean };

async function fetchPage(path: string, cookie?: string) {
  const started = Date.now();
  const res = await fetch(base + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
  // React separates adjacent text nodes with <!-- -->; drop them so "Bước {n}/4" matches as text.
  const html = (await res.text()).replaceAll("<!-- -->", "");
  return { status: res.status, html, ms: Date.now() - started };
}

async function main() {
  const { userId, cookie } = await signInSmokeUser();

  const sessions = await db
    .select({ id: schema.workoutSessions.id, finishedAt: schema.workoutSessions.finishedAt })
    .from(schema.workoutSessions)
    .where(eq(schema.workoutSessions.userId, userId))
    .orderBy(desc(schema.workoutSessions.startedAt));
  const open = sessions.find((s) => !s.finishedAt);
  const finished = sessions.find((s) => s.finishedAt);
  const [plan] = await db
    .select({ id: schema.plans.id })
    .from(schema.plans)
    .where(and(eq(schema.plans.userId, userId), eq(schema.plans.status, "active")));
  if (!open || !finished || !plan) throw new Error("Smoke-test data missing; run `npm run smoke:seed` first.");

  const checks: Check[] = [
    { path: "/", expect: ["Bắt đầu miễn phí"], signedOut: true },
    { path: "/login", expect: ["Đăng nhập"], signedOut: true },
    { path: "/plan", expect: ["NEXT_REDIRECT;replace;/login"], signedOut: true },
    { path: "/plan", expect: ["[Test] Toàn thân 3 buổi", "Bạn đang tập dở", "Toàn thân A"] },
    { path: "/plan?week=4", expect: ["Tuần giảm tải"] },
    { path: "/progress", expect: ["Khối lượng tạ mỗi tuần", "Cân nặng", "Lịch sử buổi tập", "Tiến bộ theo bài tập"] },
    { path: "/progress?exercise=Pushups", expect: ["Số rep cao nhất mỗi buổi"] },
    { path: `/workout/${open.id}`, expect: ["Kết thúc buổi tập", "Lần trước"] },
    { path: `/workout/${finished.id}`, expect: ["Hoàn thành buổi tập!", "Kỷ lục mới"] },
    { path: "/onboarding", expect: ["Bước 1/4", "Cập nhật thông tin sẽ tạo lịch tập mới"] },
    { path: "/coach", expect: ["Hỏi Coach...", "Coach là AI nên có thể sai"] },
    { path: "/nutrition", expect: ["Năng lượng hôm nay", "Bữa sáng", "Phở bò", "Còn", "Thêm món"] },
    { path: "/nutrition/add", expect: ["Thêm món", "Món hay ăn"] },
    { path: "/nutrition/plan", expect: ["Thực đơn", "Tạo cho 7 ngày tới"] },
    { path: "/nutrition/suggest", expect: ["Hôm nay ăn gì?"] },
    { path: "/nutrition/history", expect: ["Lịch sử dinh dưỡng", "Nhận xét tuần này"] },
    { path: "/nutrition/profile", expect: ["Hồ sơ dinh dưỡng", "Mục tiêu mỗi ngày", "Mifflin"] },
    { path: "/nutrition/foods/pho-bo", expect: ["Phở bò", "Công thức dùng để tính"] },
    { path: "/profile", expect: ["Đăng xuất", "Dinh dưỡng"] },
  ];

  let failed = 0;
  for (const check of checks) {
    const { status, html, ms } = await fetchPage(check.path, check.signedOut ? undefined : cookie);
    const problems: string[] = [];
    if (status !== 200) problems.push(`HTTP ${status}`);
    for (const marker of ERROR_MARKERS) if (marker.test(html)) problems.push(`error marker ${marker}`);
    if (!check.signedOut && html.includes("NEXT_REDIRECT;replace;/login")) problems.push("bounced to /login");
    for (const text of check.expect) if (!html.includes(text)) problems.push(`missing "${text}"`);

    const label = `${check.signedOut ? "(signed out) " : ""}${check.path}`;
    if (problems.length) failed++;
    console.log(
      `${problems.length ? "❌" : "✅"} ${label.padEnd(60)} ${String(ms).padStart(5)}ms  ${problems.join("; ")}`,
    );
  }

  console.log(
    failed
      ? `\n${failed}/${checks.length} checks failed against ${base}`
      : `\nAll ${checks.length} checks passed against ${base}`,
  );
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
