import { Navigate, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Shell } from "@/components/shell";
import { Badge, Button, Field, Input, PasswordInput } from "@/components/ui";
import {
  generateSupportCodeFn,
  listAcademiesFn,
  mpStatusFn,
  prepareWhatsAppFn,
  recoverHiddenFn,
  saveMpTokenFn,
  setAccessFn,
  setPlanFn,
  setTempPasswordFn,
  type AcademyAccess,
  type AcademyPlan,
  type AcademyRow,
} from "@/lib/mae-api";
import { isMaeEmail } from "@/lib/site";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { formatDatePt } from "@/lib/money";

export const Route = createFileRoute("/empresa")({ component: EmpresaPage });

export function EmpresaPage() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <Shell><p className="text-sm text-muted">Carregando…</p></Shell>;
  if (!isMaeEmail(user?.primaryEmail)) {
    return <Navigate to="/" />;
  }
  return (
    <Shell>
      <EmpresaBody />
    </Shell>
  );
}

function membership(row: AcademyRow) {
  if (row.access === "blocked") return { label: "Bloqueada", tone: "danger" as const };
  if (row.access === "vitalicio") return { label: "Vitalício", tone: "success" as const };
  if (row.plan === "trial") return { label: "Trial", tone: "warning" as const };
  return { label: "Completo", tone: "neutral" as const };
}

type Reveal = {
  kind: "code" | "password";
  title: string;
  value: string;
  email: string;
  hint: string;
};

function EmpresaBody() {
  const [rows, setRows] = useState<AcademyRow[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [mpOn, setMpOn] = useState(false);
  const [mpToken, setMpToken] = useState("");
  const [q, setQ] = useState("");
  const [waNote, setWaNote] = useState("Preparando o WhatsApp das academias…");
  const [waByUser, setWaByUser] = useState<Record<string, string>>({});
  const [recover, setRecover] = useState<string[]>([]);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void listAcademiesFn()
      .then(setRows)
      .catch((e: unknown) => {
        setRows([]);
        setErr(e instanceof Error ? e.message : "Não carregou.");
      });
    void mpStatusFn()
      .then((s) => setMpOn(s.configured))
      .catch(() => setMpOn(false));
    void prepareWhatsAppFn()
      .then((prep) => {
        const open = prep.reduce((n, r) => n + r.open, 0);
        const waiting = prep.reduce((n, r) => n + r.waiting, 0);
        const bad = prep.filter((r) => r.error).length;
        const next: Record<string, string> = {};
        for (const r of prep) {
          next[r.userId] = r.error ? "Não preparou" : r.waiting === 0 && r.open > 0 ? "Conectado" : "Falta ler o QR";
        }
        setWaByUser(next);
        setWaNote(
          `WhatsApp preparado em ${prep.length} academia${prep.length === 1 ? "" : "s"}. ${open} unidade${open === 1 ? "" : "s"} conectada${open === 1 ? "" : "s"}. ${waiting} ainda precisa${waiting === 1 ? "" : "m"} ler o QR.${bad ? ` ${bad} não preparou.` : ""}`,
        );
      })
      .catch((e: unknown) => setWaNote(e instanceof Error ? e.message : "Não preparou o WhatsApp."));
    void recoverHiddenFn()
      .then(async (notes) => {
        setRecover(notes.map((n) => n.text));
        if (notes.some((n) => n.text.startsWith("Recuperei"))) setRows(await listAcademiesFn());
      })
      .catch((e: unknown) => setRecover([e instanceof Error ? e.message : "Não consegui procurar a lista solta."]));
  }, []);

  async function run(key: string, work: () => Promise<AcademyRow[]>) {
    setBusy(key);
    setErr("");
    try {
      setRows(await work());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não salvou.");
    } finally {
      setBusy("");
    }
  }

  function setAccess(userId: string, access: AcademyAccess) {
    void run(userId + access, () => setAccessFn({ data: { userId, access } }));
  }

  function setPlan(userId: string, plan: AcademyPlan) {
    void run(userId + plan, () => setPlanFn({ data: { userId, plan } }));
  }

  async function genCode(userId: string) {
    setBusy(userId + "code");
    setErr("");
    setCopied(false);
    try {
      const res = await generateSupportCodeFn({ data: { userId } });
      setReveal({
        kind: "code",
        title: `Código de suporte — ${res.name}`,
        value: res.code,
        email: res.email,
        hint: res.hint,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não gerou o código.");
    } finally {
      setBusy("");
    }
  }

  async function genTemp(userId: string) {
    setBusy(userId + "temp");
    setErr("");
    setCopied(false);
    try {
      const res = await setTempPasswordFn({ data: { userId } });
      setReveal({
        kind: "password",
        title: `Senha temporária — ${res.name}`,
        value: res.password,
        email: res.email,
        hint: res.hint,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Não definiu a senha.");
    } finally {
      setBusy("");
    }
  }

  async function copyValue() {
    if (!reveal) return;
    try {
      await navigator.clipboard.writeText(reveal.value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">Empresa mãe</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Academias</h1>
      <p className="mt-1 text-sm text-muted">
        Toda academia que se cadastrou. Trial, Completo R$ 99,00 ou vitalício — e bloqueio pelo UID.
      </p>
      <p className="mt-3 text-sm text-muted">{waNote}</p>
      {recover.map((line) => (
        <p key={line} className="mt-2 text-sm text-fg">{line}</p>
      ))}

      {reveal ? (
        <div className="mt-6 max-w-xl rounded-lg border border-border bg-surface p-5">
          <p className="text-sm font-medium">{reveal.title}</p>
          <p className="mt-1 text-xs text-muted">{reveal.email}</p>
          <p className="mt-4 rounded-sm bg-bg px-4 py-3 text-center font-mono text-2xl font-semibold tracking-widest tabular">
            {reveal.value}
          </p>
          <p className="mt-3 text-sm text-muted">{reveal.hint}</p>
          {reveal.kind === "code" ? (
            <p className="mt-2 text-xs text-subtle">Válido por 2 horas · uso único</p>
          ) : (
            <p className="mt-2 text-xs text-subtle">Sessões antigas foram desconectadas</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" onClick={() => void copyValue()}>
              {copied ? "Copiado" : "Copiar"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setReveal(null)}>
              Fechar
            </Button>
          </div>
        </div>
      ) : null}

      <form
        className="mt-6 max-w-xl rounded-lg border border-border bg-surface p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void run("mp", async () => {
            await saveMpTokenFn({ data: { token: mpToken } });
            setMpOn(true);
            setMpToken("");
            return rows ?? [];
          });
        }}
      >
        <p className="text-sm font-medium">Mercado Pago</p>
        <p className="mt-1 text-sm text-muted">
          Cole o Access Token de produção. O R$ 99,00 de cada academia cai nessa conta.
        </p>
        <p className="mt-2 text-xs text-subtle">{mpOn ? "Ligado" : "Ainda não ligado"}</p>
        <div className="mt-3">
          <Field label="Access Token">
            <PasswordInput value={mpToken} onChange={(e) => setMpToken(e.target.value)} autoComplete="off" />
          </Field>
        </div>
        <Button className="mt-3" type="submit" disabled={!!busy || mpToken.trim().length < 20}>
          {busy === "mp" ? "Salvando…" : "Salvar token"}
        </Button>
      </form>
      {err ? <p className="mt-3 text-sm text-danger">{err}</p> : null}
      {rows === null ? (
        <p className="mt-6 text-sm text-muted">Carregando academias…</p>
      ) : (
        <>
          <div className="mt-6 max-w-xl">
            <Field label="Buscar academia">
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, e-mail ou Fênix" />
            </Field>
            <p className="mt-2 text-xs text-subtle">
              {rows.length} academia{rows.length === 1 ? "" : "s"} no TatameSmart
            </p>
          </div>
          {(() => {
            const term = q.trim().toLowerCase();
            const shown = term
              ? rows.filter(
                  (r) =>
                    r.name.toLowerCase().includes(term) ||
                    r.email.toLowerCase().includes(term) ||
                    r.note.toLowerCase().includes(term) ||
                    r.userId.toLowerCase().includes(term),
                )
              : rows;
            if (!shown.length) {
              return <p className="mt-6 text-sm text-muted">Nenhuma academia com esse nome.</p>;
            }
            return (
        <div className="mt-4 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-border bg-surface text-xs text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Academia</th>
                <th className="px-4 py-3 font-medium">Plano</th>
                <th className="px-4 py-3 font-medium">Desde</th>
                <th className="px-4 py-3 font-medium">UID</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const m = membership(r);
                return (
                  <tr key={r.userId} className="border-b border-border last:border-0 align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.name}</p>
                      <p className="mt-1 text-xs text-muted">{r.email}</p>
                      <p className="mt-1 text-xs text-subtle">{r.students} aluno{r.students === 1 ? "" : "s"}</p>
                      {waByUser[r.userId] ? <p className="mt-1 text-xs text-subtle">{waByUser[r.userId]}</p> : null}
                      {r.note ? <p className="mt-1 text-xs text-subtle">{r.note}</p> : null}
                      {r.demo ? <p className="mt-1 text-xs text-subtle">Demonstração</p> : null}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={m.tone}>{m.label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {r.createdAt ? formatDatePt(r.createdAt.slice(0, 10)) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[11rem] break-all font-mono text-xs text-subtle">{r.userId}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void genCode(r.userId)}>
                          {busy === r.userId + "code" ? "Gerando…" : "Código suporte"}
                        </Button>
                        <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void genTemp(r.userId)}>
                          {busy === r.userId + "temp" ? "Gerando…" : "Senha temporária"}
                        </Button>
                        <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setPlan(r.userId, "trial")}>
                          Trial
                        </Button>
                        <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setPlan(r.userId, "completo")}>
                          Completo
                        </Button>
                        <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setAccess(r.userId, "vitalicio")}>
                          Vitalício
                        </Button>
                        {r.access === "blocked" ? (
                          <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setAccess(r.userId, "ok")}>
                            Liberar
                          </Button>
                        ) : (
                          <Button type="button" variant="danger" disabled={!!busy} onClick={() => setAccess(r.userId, "blocked")}>
                            Bloquear
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
            );
          })()}
        </>
      )}
    </>
  );
}
