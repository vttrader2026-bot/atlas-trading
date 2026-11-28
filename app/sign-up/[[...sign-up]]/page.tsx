import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import Logo from "@/components/Logo";

export default function SignUpPage() {
  return (
    <main className="flex flex-col items-center gap-8 px-6 py-16">
      <Link href="/" aria-label="Atlas Trading" className="inline-flex">
        <Logo size="large" />
      </Link>
      <SignUp />
    </main>
  );
}
