// ELITE-COMPARE-v1: shows a limit message and turns its ELITE sentence into the same gold underlined /elite link the Watchlist uses.
// Display only. It never decides a limit; if the sentence is not in the message the text is shown as it is.
import Link from "next/link";

export default function UpgradeText({ text, pitch }: { text: string; pitch: string }) {
  const i = pitch ? text.indexOf(pitch) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <Link href="/elite" className="text-gold underline">{pitch}</Link>
      {text.slice(i + pitch.length)}
    </>
  );
}
