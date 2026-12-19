import { useEffect, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { db } from "@/components/admin/comum";

/**
 * Painel espelho do sorteio: uma tela só com o palco, para o telão. Quem
 * comanda é a aba Sorteio da área restrita. O espelho pode estar em outra
 * janela do mesmo navegador (BroadcastChannel) ou em outro computador, o que
 * transmite para o telão: aí as duas pontas conversam pelo Supabase Realtime,
 * num canal com o código que a aba Sorteio mostra. O espelho não precisa de
 * login nem lê nada do banco.
 */
export const CANAL_ESPELHO = "confra2026:sorteio-espelho";
const CHAVE_CODIGO = "confra2026:espelho-codigo";
/** Sem 0/O nem 1/I/L, para ninguém errar ao digitar no outro computador. */
const LETRAS_CODIGO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** De quanto em quanto tempo o telão pede o estado (também avisa que está vivo). */
export const PULSO_ESPELHO_MS = 4000;

export type NomeNoPalco = { id: string; nome: string; detalhe: string };

export type EstadoEspelho = {
  titulo: string;
  rotulo: string;
  /** Nome que passa na tela enquanto o sorteio "gira". */
  girando: string | null;
  sorteados: NomeNoPalco[];
};

export type MensagemEspelho = { tipo: "estado"; estado: EstadoEspelho } | { tipo: "pedir" };

export const canalRemotoDoEspelho = (codigo: string) => `confra2026-sorteio-espelho-${codigo}`;

const limparCodigo = (texto: string) =>
  texto
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);

/** Código deste navegador para o telão; criado uma vez e guardado. */
export function codigoDoEspelho(): string {
  try {
    const guardado = limparCodigo(localStorage.getItem(CHAVE_CODIGO) ?? "");
    if (guardado.length >= 6) return guardado;
  } catch {
    // Navegação privada: vale um código novo a cada abertura
  }
  const sorte = new Uint32Array(6);
  crypto.getRandomValues(sorte);
  const novo = [...sorte].map((n) => LETRAS_CODIGO[n % LETRAS_CODIGO.length]).join("");
  try {
    localStorage.setItem(CHAVE_CODIGO, novo);
  } catch {
    // Sem onde guardar: segue com o código desta abertura
  }
  return novo;
}

const comHash = () => window.location.hash.startsWith("#/");

/** Endereço do espelho, no site estático (por hash) ou no site com rotas. */
export function enderecoDoEspelho(codigo: string): string {
  return comHash()
    ? `${window.location.origin}${window.location.pathname}#/telao/${codigo}`
    : `${window.location.origin}/telao?c=${codigo}`;
}

/** Código que veio no endereço do espelho ("#/telao/ABC123" ou "?c=ABC123"). */
function codigoNoEndereco(): string {
  const noHash = /^#\/telao\/([a-z0-9]+)/i.exec(window.location.hash)?.[1];
  return limparCodigo(noHash ?? new URLSearchParams(window.location.search).get("c") ?? "");
}

/** O miolo do palco em tamanho de telão: rótulo e nome (ou nomes) sorteados. */
export function PalcoSorteio({ rotulo, girando, sorteados }: Omit<EstadoEspelho, "titulo">) {
  const unico = sorteados.length === 1 ? sorteados[0] : undefined;
  return (
    <main
      className="flex flex-1 flex-col items-center justify-center px-[4vw] text-center"
      aria-live="polite"
    >
      <p className="text-[clamp(0.875rem,1.6vw,1.75rem)] font-semibold uppercase tracking-[0.35em] text-gold">
        {rotulo}
      </p>
      <div className="mt-[3vh] flex min-h-[38vh] w-full flex-col items-center justify-center">
        {girando !== null ? (
          <p className="font-display text-[clamp(2.5rem,8.5vw,10rem)] uppercase leading-[1.02] text-primary-foreground/45 [overflow-wrap:anywhere]">
            {girando}
          </p>
        ) : unico ? (
          <>
            <p className="font-display text-[clamp(2.75rem,9.5vw,11rem)] uppercase leading-[1.02] text-gold [overflow-wrap:anywhere]">
              {unico.nome}
            </p>
            <p className="mt-[3vh] text-[clamp(1rem,2.4vw,2.5rem)] text-primary-foreground/75">
              {unico.detalhe}
            </p>
          </>
        ) : sorteados.length > 1 ? (
          <ol
            className={`grid max-h-[62vh] w-full gap-x-[4vw] overflow-y-auto text-left ${
              sorteados.length > 10
                ? "grid-cols-3 gap-y-[1.2vh] text-[clamp(1rem,2vw,2.25rem)]"
                : sorteados.length > 5
                  ? "grid-cols-2 gap-y-[1.8vh] text-[clamp(1.25rem,3vw,3.5rem)]"
                  : "max-w-[80vw] gap-y-[2.2vh] text-[clamp(1.5rem,4.4vw,5rem)]"
            }`}
          >
            {sorteados.map((s, n) => (
              <li key={s.id} className="flex items-baseline gap-[0.6em]">
                <span className="w-[1.6em] shrink-0 text-right text-[0.55em] font-semibold tabular-nums text-primary-foreground/50">
                  {n + 1}
                </span>
                <div className="min-w-0">
                  <p className="font-display uppercase leading-[1.05] text-gold [overflow-wrap:anywhere]">
                    {s.nome}
                  </p>
                  <p className="mt-[0.2em] text-[0.4em] text-primary-foreground/75">{s.detalhe}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="font-display text-[clamp(2rem,6vw,6.5rem)] leading-tight text-primary-foreground/30">
            Quem será?
          </p>
        )}
      </div>
    </main>
  );
}

/** A tela do espelho: mostra o que a aba Sorteio mandar, sem nenhum controle. */
export function EspelhoSorteioPage() {
  const [estado, setEstado] = useState<EstadoEspelho | null>(null);
  const [telaCheia, setTelaCheia] = useState(false);
  const [codigo, setCodigo] = useState(codigoNoEndereco);
  const [digitado, setDigitado] = useState("");
  /** Hora da última mensagem do painel, para avisar se a conexão cair. */
  const [ultima, setUltima] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());
  const palco = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = "Sorteio — Confraternização 2026";
    const relogio = window.setInterval(() => setAgora(Date.now()), 2000);
    return () => window.clearInterval(relogio);
  }, []);

  const receber = (novo: EstadoEspelho) => {
    setEstado(novo);
    setUltima(Date.now());
  };

  // Mesma máquina: a janela aberta pelo botão da aba Sorteio
  useEffect(() => {
    if (typeof BroadcastChannel !== "function") return;
    const canal = new BroadcastChannel(CANAL_ESPELHO);
    canal.onmessage = (e: MessageEvent<MensagemEspelho>) => {
      if (e.data?.tipo === "estado") receber(e.data.estado);
    };
    const pedir = () => canal.postMessage({ tipo: "pedir" } satisfies MensagemEspelho);
    pedir();
    const pulso = window.setInterval(pedir, PULSO_ESPELHO_MS);
    return () => {
      window.clearInterval(pulso);
      canal.close();
    };
  }, []);

  // Outro computador: canal do Supabase Realtime com o código do painel
  useEffect(() => {
    if (!codigo) return;
    let ligado = false;
    const canal = db.channel(canalRemotoDoEspelho(codigo), {
      config: { broadcast: { self: false } },
    });
    const pedir = () => {
      if (ligado) void canal.send({ type: "broadcast", event: "pedir", payload: {} });
    };
    canal
      .on("broadcast", { event: "estado" }, ({ payload }) => receber(payload as EstadoEspelho))
      .subscribe((situacao) => {
        ligado = situacao === "SUBSCRIBED";
        pedir();
      });
    const pulso = window.setInterval(pedir, PULSO_ESPELHO_MS);
    return () => {
      window.clearInterval(pulso);
      void db.removeChannel(canal);
    };
  }, [codigo]);

  useEffect(() => {
    const aoMudar = () => setTelaCheia(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

  const pedirTelaCheia = () => void palco.current?.requestFullscreen?.().catch(() => {});

  function entrarComCodigo(e: React.FormEvent) {
    e.preventDefault();
    const novo = limparCodigo(digitado);
    if (novo.length < 4) return;
    if (comHash()) window.location.hash = `#/telao/${novo}`;
    else window.history.replaceState(null, "", `?c=${novo}`);
    setCodigo(novo);
  }

  const semSinal = estado !== null && agora - ultima > PULSO_ESPELHO_MS * 3;

  return (
    <div
      ref={palco}
      onDoubleClick={pedirTelaCheia}
      className="fixed inset-0 flex cursor-default flex-col bg-navy-deep text-primary-foreground"
    >
      <header className="flex items-start justify-between gap-4 px-[4vw] pt-[4vh]">
        <div>
          <p className="text-[clamp(0.75rem,1.2vw,1.25rem)] font-semibold uppercase tracking-[0.35em] text-gold">
            Confraternização 2026
          </p>
          <p className="mt-1 font-display text-[clamp(1.5rem,3.2vw,3.5rem)] leading-none">
            {estado?.titulo ?? "Sorteio"}
          </p>
        </div>
        {!telaCheia && (
          <button
            type="button"
            onClick={pedirTelaCheia}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-white/20 px-3.5 text-sm font-medium text-primary-foreground/70 transition-colors hover:bg-white/10 hover:text-primary-foreground"
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            Tela cheia
          </button>
        )}
      </header>
      <PalcoSorteio
        rotulo={estado?.rotulo ?? "Sorteio"}
        girando={estado?.girando ?? null}
        sorteados={estado?.sorteados ?? []}
      />
      <footer className="flex min-h-[10vh] flex-col items-center justify-end gap-3 px-[4vw] pb-[4vh] text-center text-[clamp(0.75rem,1.1vw,1.125rem)] text-primary-foreground/50">
        {estado === null && !codigo && (
          <form
            onSubmit={entrarComCodigo}
            className="flex flex-wrap items-center justify-center gap-2"
          >
            <label htmlFor="codigo-telao">Código do telão (está na aba Sorteio):</label>
            <input
              id="codigo-telao"
              value={digitado}
              onChange={(e) => setDigitado(limparCodigo(e.target.value))}
              autoComplete="off"
              autoCapitalize="characters"
              className="h-10 w-36 rounded-lg border border-white/25 bg-transparent px-3 text-center text-base font-semibold tracking-[0.25em] text-primary-foreground outline-none focus:border-gold"
            />
            <button
              type="submit"
              className="h-10 rounded-lg bg-gold px-4 text-sm font-semibold text-navy-deep"
            >
              Conectar
            </button>
          </form>
        )}
        {estado === null && codigo && (
          <p>Telão {codigo}: aguardando o painel do sorteio. Deixe a aba Sorteio aberta.</p>
        )}
        {semSinal && !telaCheia && <p>Sem sinal do painel do sorteio. Tentando reconectar…</p>}
      </footer>
    </div>
  );
}
