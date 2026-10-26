import { ThemeToggle } from "@/components/theme-toggle";
import { ButtonLink } from "@/components/ui";

const FEATURES = [
  {
    title: "Lịch tập riêng cho bạn",
    body: "Trả lời vài câu hỏi về thể trạng, mục tiêu và dụng cụ. AI soạn lịch 4 tuần phù hợp với bạn.",
  },
  {
    title: "Tăng dần độ khó",
    body: "Mỗi tuần tăng rep hoặc set để cơ thể tiến bộ đều, có tuần giảm tải để hồi phục.",
  },
  {
    title: "Tập ở đâu cũng được",
    body: "Phòng gym, tại nhà có tạ đơn, hay không có dụng cụ nào. Gần 900 bài tập có ảnh minh hoạ.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-12 px-4 py-16">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <p className="text-xl font-bold">
            AI <span className="text-primary">PT</span>
          </p>
          <ThemeToggle />
        </div>
        <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
          Huấn luyện viên cá nhân AI, <span className="text-primary">miễn phí</span>.
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground">
          Lịch tập cá nhân hoá theo mục tiêu của bạn, ai mới bắt đầu cũng làm theo được.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <ButtonLink href="/signup">Bắt đầu miễn phí</ButtonLink>
          <ButtonLink href="/login" variant="secondary">
            Đăng nhập
          </ButtonLink>
        </div>
      </div>

      <ul className="grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <li key={f.title} className="space-y-1.5 rounded-2xl border border-border bg-card p-5">
            <h2 className="font-semibold">{f.title}</h2>
            <p className="text-sm text-muted-foreground">{f.body}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
