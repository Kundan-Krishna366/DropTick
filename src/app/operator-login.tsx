import { ArrowRight, MapPin } from "lucide-react";
import Brand from "./brand";
import DeliverySkyline from "./delivery-skyline";
import ThemeToggle from "./theme-toggle";
import { demoLogin } from "@/lib/auth/demo";
import { form, type Operate } from "./dashboard";

export default function OperatorLogin({ message, operate }: { message: string; operate: Operate }) {
  return (
    <main className="relative isolate flex min-h-dvh flex-col font-pixel text-xl leading-tight [&_h1]:text-[32px] [&_h1]:leading-none [&_h1]:font-normal [&_h1]:tracking-normal">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(var(--color-line)_1px,transparent_1px)] bg-size-[9px_9px] mask-[radial-gradient(ellipse,transparent_25%,black)]"
      />
      <header className="flex items-center justify-between px-3 py-5 sm:px-10">
        <Brand />
        <div className="flex items-center gap-2 sm:gap-4">
          <span className="flex items-center gap-1.5 text-base tracking-wide text-muted sm:text-xl">
            <MapPin size={14} /> Faridabad, IN
          </span>
          <ThemeToggle />
        </div>
      </header>
      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-5 py-6 text-center">
        <p className="mb-5 text-lg tracking-[.14em] uppercase">
          Dispatch simulator
        </p>
        <h2 className="mx-auto text-[clamp(2rem,13vw,8rem)] leading-[.82] font-normal tracking-normal">
          From warehouse
          <br />
          to <em className="text-warning not-italic">doorstep.</em>
        </h2>
        <p className="mt-6 max-w-md text-balance sm:text-2xl">
          Dispatch riders across Faridabad and see which orders reach the customer in ten minutes.
        </p>
        <form
          className="mt-8 grid w-full max-w-xs items-end gap-3 text-left [&_label]:gap-1 [&_label]:text-xl [&_label]:font-normal [&_input]:leading-6 [&_input]:text-ink sm:max-w-xl sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(e) => void operate("auth/login", "POST", form(e))}
        >
          <label>
            Email
            <input
              required
              type="email"
              autoComplete="username"
              name="email"
              defaultValue={demoLogin.email}
              placeholder="Email"
            />
          </label>
          <label>
            Password
            <input
              required
              type="password"
              autoComplete="current-password"
              name="password"
              defaultValue={demoLogin.password}
              placeholder="Password"
            />
          </label>
          <button className="px-6 text-2xl leading-6 font-normal sm:col-auto">
            Sign in <ArrowRight size={16} />
          </button>
        </form>
        <p className="mt-4 text-lg text-balance">Demo credentials filled in. You can also use your own account.</p>
        <p className="mt-2 text-warning" role="status">
          {message === "Sign in to continue" ? "" : message}
        </p>
      </section>
      <DeliverySkyline />
    </main>
  );
}
