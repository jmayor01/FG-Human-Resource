/** Where someone is in registering an employee. */
export function Steps({ now }: { now: 1 | 2 }) {
  return (
    <ol className="steps">
      {["Details", "Face scan"].map((name, i) => (
        <li key={name} aria-current={now === i + 1 ? "step" : undefined} className={now > i + 1 ? "past" : undefined}>
          <span>{now > i + 1 ? "✓" : i + 1}</span>{name}
        </li>
      ))}
    </ol>
  );
}
