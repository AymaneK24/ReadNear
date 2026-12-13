/** Onboarding progress bars (the prototype's bars(n)). */
export function Bars({ n }: { n: number }) {
  return (
    <div className="bars">
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={i <= n ? "on" : ""} />
      ))}
    </div>
  );
}
