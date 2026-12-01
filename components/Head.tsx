export default function Head({ titulo, sub, children }: { titulo: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex gap-4 items-end flex-wrap mb-5">
      <div className="flex-[1_1_320px]">
        <h1 className="h1">{titulo}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
