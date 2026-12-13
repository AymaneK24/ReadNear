/** A scrolling tab screen with the prototype's large title header. */
export function Screen({
  title,
  eyebrow,
  action,
  pushed,
  children,
}: {
  title?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  pushed?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={`screen${pushed ? " pushed" : ""}`}>
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      {title && (
        <div className="titlerow">
          <h1 className="large">{title}</h1>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}
