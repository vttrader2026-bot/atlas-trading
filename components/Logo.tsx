// ATLAS TRADING logo: the symbol is inline SVG (traced from the official artwork, files in /public/brand);
// the wordmark stays live text so it follows the light/dark theme. Gold and blue read on both themes.
export default function Logo({ size = "nav" }: { size?: "nav" | "large" }) {
  const large = size === "large";
  const h = large ? 44 : 28;
  const w = Math.round((h * 725) / 470);

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width={w}
        height={h}
        // Navbar: slightly smaller symbol on phones so the header always leaves room for the menu button.
        className={large ? undefined : "h-6 w-auto shrink-0 sm:h-7"}
        viewBox="20 30 725 470"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
<linearGradient id="at-ag" gradientUnits="userSpaceOnUse" x1="250" y1="90" x2="520" y2="330"><stop offset="0" stopColor="#FBE6A6"/><stop offset=".5" stopColor="#F0B957"/><stop offset="1" stopColor="#D99A2E"/></linearGradient>
<linearGradient id="at-dg" gradientUnits="userSpaceOnUse" x1="200" y1="330" x2="460" y2="420"><stop offset="0" stopColor="#E9B04A"/><stop offset="1" stopColor="#B8741A"/></linearGradient>
<linearGradient id="at-tg" gradientUnits="userSpaceOnUse" x1="368" y1="235" x2="420" y2="315"><stop offset="0" stopColor="#F3CB78"/><stop offset="1" stopColor="#C98A2A"/></linearGradient>
<linearGradient id="at-w1" gradientUnits="userSpaceOnUse" x1="135" y1="445" x2="730" y2="330"><stop offset="0" stopColor="#0E5CC0"/><stop offset=".6" stopColor="#22A2EE"/><stop offset="1" stopColor="#4AD2FA"/></linearGradient>
<linearGradient id="at-w2" gradientUnits="userSpaceOnUse" x1="280" y1="480" x2="735" y2="380"><stop offset="0" stopColor="#0B4DAE"/><stop offset=".6" stopColor="#1C8FE3"/><stop offset="1" stopColor="#37BDF3"/></linearGradient>
<linearGradient id="at-rg" gradientUnits="userSpaceOnUse" x1="75" y1="340" x2="540" y2="60"><stop offset="0" stopColor="#9C6A2A" stopOpacity=".6"/><stop offset=".35" stopColor="#E4B25A"/><stop offset="1" stopColor="#F6DC92"/></linearGradient>
<linearGradient id="at-rg2" gradientUnits="userSpaceOnUse" x1="640" y1="155" x2="695" y2="300"><stop offset="0" stopColor="#D8A850" stopOpacity=".9"/><stop offset="1" stopColor="#9C6A2A" stopOpacity=".2"/></linearGradient>
<linearGradient id="at-sg" gradientUnits="userSpaceOnUse" x1="573" y1="37" x2="573" y2="193"><stop offset="0" stopColor="#FFF0B8"/><stop offset="1" stopColor="#E2A83E"/></linearGradient>
</defs>

<path d="M573.0,37.0 L580.8,107.2 L635.0,115.0 L580.8,122.8 L573.0,193.0 L565.2,122.8 L511.0,115.0 L565.2,107.2Z" fill="url(#at-sg)"/>
<path fill="url(#at-w2)" d="M280,478 C430,480 540,412 612,376 C682,342 724,392 733,474 C698,424 648,410 596,438 C500,486 400,498 280,480Z"/>
<path fill="#0A3F94" fillOpacity=".55" d="M430,470 C520,455 600,428 700,442 C620,448 540,474 430,470Z"/>
<path fill="url(#at-w1)" d="M135,442 C290,452 430,386 555,322 C640,286 706,318 728,380 C686,346 636,350 566,376 C440,432 290,470 135,442Z"/>
<path fill="url(#at-ag)" fillRule="evenodd" d="M390,70 L553,283 C530,293 500,300 470,304 C405,338 300,384 215,408 C150,424 90,446 30,462 C85,425 118,408 150,388 Z M391,176 L488,300 C440,312 380,325 335,334 C310,340 290,346 275,350 Z"/>
<path fill="url(#at-dg)" d="M176,392 C250,352 330,350 440,322 L472,304 C400,332 300,374 210,394 Z"/>
<path fill="url(#at-tg)" d="M324,300 L368,308 L368,240 L368,232 L377,232 L377,238 L384,238 L384,232 L393,232 L393,238 L400,238 L400,232 L409,232 L409,238 L418,238 L418,320 L440,322 L330,334 L324,330Z"/>
<path fill="#001737" d="M381,247 a4,4 0 0 1 8,0 v12 h-8Z M405,290 a4,4 0 0 1 8,0 v12 h-8Z"/>
      </svg>
      <span
        className={`flex items-baseline gap-1.5 tracking-tight font-semibold ${
          size === "large" ? "text-3xl" : "text-lg"
        }`}
      >
        <span className={`tracking-[0.04em] ${large ? "" : "max-[339px]:hidden"}`}>ATLAS</span>
        <span
          className={`text-gold font-medium ${
            large ? "text-lg tracking-[0.18em]" : "text-[0.7em] tracking-[0.18em] max-[449px]:hidden"
          }`}
        >
          TRADING
        </span>
      </span>
    </span>
  );
}
