// Signature detail: addresses and hashes in mono with the first and last four characters set apart,
// the part people actually compare when they check a wallet.
export default function Hash({ value }: { value?: string | null }) {
  const text = String(value ?? '');
  if (text.length <= 12) return <span className="hash">{text}</span>;
  return (
    <span className="hash">
      <b>{text.slice(0, 4)}</b>
      {text.slice(4, -4)}
      <b>{text.slice(-4)}</b>
    </span>
  );
}
