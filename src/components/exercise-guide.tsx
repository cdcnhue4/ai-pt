import { exerciseImageUrl } from "@/lib/exercises";

/** Collapsible "how to" with the dataset's two position photos and step-by-step instructions. */
export function ExerciseGuide({ images, instructions }: { images: string[]; instructions: string[] }) {
  return (
    <details className="group mt-3">
      <summary className="cursor-pointer text-sm font-medium text-primary">Xem hướng dẫn</summary>
      <div className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {images.slice(0, 2).map((src) => (
            // Images come straight from the dataset's GitHub; next/image optimisation would burn the free quota.
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={exerciseImageUrl(src)} alt="" loading="lazy" className="w-full rounded-xl bg-muted" />
          ))}
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          {instructions.map((step, n) => (
            <li key={n}>{step}</li>
          ))}
        </ol>
      </div>
    </details>
  );
}
