import { ArrowRight, Truck, MapPin } from "lucide-react";
import ThemeToggle from "./theme-toggle";
import { demoLogin } from "@/lib/auth/demo";
import { form, type Operate } from "./dashboard";
export default function OperatorLogin({ message, operate }: { message: string; operate: Operate }) {
  return (
    <main className="m-auto grid min-h-dvh w-full max-w-[960px] content-center p-4 md:grid-cols-[1fr_1.08fr] md:p-6">
      <section className="rounded-2xl border bg-panel p-6 md:rounded-r-none md:p-10">
        <header className="mb-12 flex flex-wrap items-center justify-between gap-2">
          <h1>
            <Truck /> OpsFleet
          </h1>
          <ThemeToggle />
        </header>
        <h2 className="mb-2">Operator sign-in</h2>
        <p>Use the demo account or enter your own credentials.</p>
        <form
          className="mt-6 mb-3 grid gap-5"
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
          <button>
            Sign in <ArrowRight size={17} />
          </button>
        </form>
        <p role="status">{message === "Sign in to continue" ? "" : message}</p>
      </section>
      <aside className="hidden items-end justify-between rounded-r-2xl bg-[#111716] bg-[url('/dispatch-streets.svg')] bg-contain bg-center bg-no-repeat p-4 text-xs text-white md:flex">
        <span className="flex items-center gap-1.5">
          <MapPin size={15} /> Faridabad, India
        </span>
        <a className="text-[10px]" href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors
        </a>
      </aside>
    </main>
  );
}
