# AI PT

Web huấn luyện viên cá nhân bằng AI cho người tự tập: tạo lịch tập theo thể trạng, ghi lại buổi tập, theo dõi tiến độ, **dinh dưỡng kiểu Việt** (nhật ký ăn, thực đơn, "Hôm nay ăn gì?") và chat với AI coach.

**Stack:** Next.js 16 (App Router) · Tailwind CSS 4 · Supabase (Postgres + Auth) · Drizzle ORM · Vercel AI SDK (Gemini free tier, Groq dự phòng)

## Setup lần đầu

### 1. Tạo tài khoản và lấy key (đều free)

| Dịch vụ | Lấy gì | Ở đâu |
|---|---|---|
| [Supabase](https://supabase.com/dashboard) | Tạo project, region **Southeast Asia (Singapore)** | — |
| | Project URL + Publishable key | Project Settings → API |
| | Chuỗi kết nối DB | Nút **Connect** → *Transaction pooler* (6543) và *Session pooler* (5432) |
| [Google AI Studio](https://aistudio.google.com/apikey) | Gemini API key | Create API key |
| [Groq](https://console.groq.com/keys) | Groq API key (dự phòng) | Create API key |

### 2. Cấu hình

```bash
cp .env.example .env.local   # rồi điền các giá trị ở bước 1
npm install
```

### 3. Tạo bảng và nạp dữ liệu bài tập

```bash
npm run db:migrate   # tạo 16 bảng trên Supabase
npm run db:seed      # nạp 876 bài tập từ data/exercises.json
npm run db:seed-foods  # nạp thư viện món Việt từ data/foods/*.json
npm run ai:ping      # kiểm tra API key AI có chạy không
```

### 4. Chạy

```bash
npm run dev          # http://localhost:3000
```

## Scripts

| Lệnh | Việc |
|---|---|
| `npm run dev` | Chạy dev server |
| `npm run typecheck` / `npm run lint` | Kiểm tra type / lint |
| `npm run db:generate` | Sinh migration sau khi sửa `src/lib/db/schema.ts` |
| `npm run db:migrate` | Áp migration lên DB |
| `npm run db:studio` | Xem dữ liệu trong DB qua giao diện web |
| `npm run db:seed` | Nạp lại thư viện bài tập, kèm bản dịch tiếng Việt trong `data/exercises.vi.json` (chạy lại an toàn) |
| `npm run db:translate` | Dịch những bài còn thiếu sang tiếng Việt bằng AI; hết quota thì chạy lại sau để dịch tiếp |
| `npm run ai:ping` | Gọi thử từng model trong `AI_MODELS` |
| `npm run check` | Typecheck + lint |
| `npm test` | Unit test (node:test qua tsx): tính mục tiêu, khẩu phần, dị ứng, lập thực đơn, kiểm tra output AI, dữ liệu món |
| `npm run test:db` | Kiểm thử tích hợp dinh dưỡng trên DB đang cấu hình: cách ly người dùng, chống ghi trùng, dị ứng trong thực đơn. Tạo 2 hồ sơ tạm rồi xoá; không gọi AI |
| `npm run db:seed-foods` | Nạp/cập nhật món ăn từ `data/foods/*.json` (chạy lại an toàn; xem `data/foods/README.md`) |
| `npm run smoke:seed` | Tạo/reset tài khoản test (SMOKE_TEST_* trong .env.local) với lịch, buổi tập, cân nặng mẫu — không tốn AI |
| `npm run smoke` | Đăng nhập tài khoản test và mở mọi trang, báo lỗi nếu trang crash/bị đá về login/thiếu nội dung. Thêm URL để chạy với web thật: `npm run smoke -- https://ai-pt-theta.vercel.app` |
| `npm run coach:try -- "câu hỏi" [url]` | Gửi 1 tin nhắn cho Coach bằng tài khoản test, in câu trả lời + tool đã gọi (tốn quota AI thật) |
| `npm run plan:try` | Tạo thử 1 lịch tập cho hồ sơ mẫu rồi xoá, để kiểm tra khi sửa prompt. Tuỳ chọn: `-- bodyweight beginner lose_fat 3 45` |

## Trước khi push

```bash
npm run check        # type + lint
npm test             # unit test
npm run smoke        # mọi trang đã đăng nhập render được (cần `npm run dev` đang chạy)
```

Build và typecheck **không** bắt được lỗi lúc render (ví dụ server component gọi hàm từ file `"use client"`); `smoke` thì bắt được. Push xong, Vercel tự deploy — chạy lại `npm run smoke -- https://ai-pt-theta.vercel.app` để chắc chắn.

## Cấu trúc

```
src/
  proxy.ts            refresh session Supabase mỗi request (Next 16 đổi tên middleware → proxy)
  app/
    (auth)/           đăng nhập, đăng ký (email + mật khẩu)
    (app)/onboarding/ form 4 bước, lưu hồ sơ rồi gọi AI tạo lịch
    (app)/plan/       xem lịch theo tuần, tạo lại lịch
    (app)/workout/    buổi tập: ghi set, đồng hồ nghỉ, tổng kết
    (app)/progress/   biểu đồ khối lượng, cân nặng, tiến bộ từng bài
    (app)/coach/      chat với AI Coach
    (app)/nutrition/  dinh dưỡng: hôm nay (nhật ký), thêm món, thực đơn, ăn gì?, lịch sử, cài đặt, chi tiết món
    (app)/profile/    hồ sơ, giao diện, đăng xuất
    api/coach/        stream trả lời của Coach + tool sửa lịch
    auth/callback/    link xác nhận email
  lib/
    ai/models.ts      mọi lời gọi AI đi qua đây; tự chuyển model khi model trước lỗi/hết quota/treo
    ai/quota.ts       giới hạn số lần gọi AI mỗi user mỗi ngày
    plans/generate.ts lọc bài tập → prompt → AI soạn 1 tuần mẫu → kiểm tra → lưu
    plans/progression.ts  nhân tuần mẫu thành 4 tuần tăng dần (không tốn AI)
    plans/edit.ts     đổi bài / chỉnh set-rep cho Coach (kiểm tra lại mọi input từ AI)
    coach/            system prompt theo dữ liệu người dùng, tool, lưu lịch sử chat
    auth.ts           lấy user/hồ sơ hiện tại phía server
    profile.ts        nhãn tiếng Việt + validate form onboarding
    db/schema.ts      schema Drizzle (nguồn sự thật cho DB)
    exercises.ts      ảnh bài tập, lọc theo dụng cụ, nhãn tiếng Việt cho nhóm cơ
    nutrition/        dinh dưỡng; phần thuần (test được): targets.ts (Mifflin–St Jeor), portions.ts, restrictions.ts (dị ứng/chế độ ăn),
                      planner.ts + plan-builder.ts (thực đơn theo quy tắc + kiểm tra output AI), suggest.ts, progress.ts, dish.ts;
                      phần server: diary.ts, meal-plans.ts, foods.ts, setup.ts
    coach/nutrition.ts  ngữ cảnh + tool dinh dưỡng cho Coach (ghi/đổi món cần người dùng xác nhận)
scripts/              seed dữ liệu, kiểm tra AI, thử tạo lịch
data/exercises.json   free-exercise-db (public domain)
data/foods/           món Việt + nguyên liệu (USDA FoodData Central, public domain); món ghép tính từ công thức
drizzle/              migration SQL
```

## Ghi chú thiết kế

- **Đổi model AI không cần sửa code:** sửa `AI_MODELS` trong `.env.local`. Model được thử lần lượt, provider nào chưa có key thì bỏ qua.
- **Tiết kiệm quota free:** những gì tính được bằng công thức (TDEE, tăng tạ theo tuần, lọc bài tập) thì không gọi AI. Bảng `ai_usage` giới hạn số lần gọi AI mỗi user mỗi ngày.
- **Dữ liệu chỉ đi qua server:** app đọc/ghi DB bằng Drizzle phía server. Mọi bảng bật RLS và không có policy, nên REST API công khai của Supabase không lộ dữ liệu.
- **Free tier Gemini có thể dùng dữ liệu để train:** chưa gửi thông tin nhạy cảm (bệnh lý, ảnh cơ thể) khi còn dùng free tier.
- **Dinh dưỡng không để AI bịa số:** AI chỉ chọn món (theo id) trong danh sách đã lọc dị ứng/chế độ ăn và viết lý do; khẩu phần, calo, đạm, giá do code tính và mọi lựa chọn được kiểm tra lại. AI lỗi/hết quota thì thực đơn tự chuyển sang quy tắc.
- **Số liệu món ăn:** nguyên liệu lấy từ USDA SR Legacy (có FDC id); món Việt là ước tính theo công thức (ghi rõ giả định), giá là ước tính tham khảo. Giao diện luôn gắn nhãn "ước tính".
