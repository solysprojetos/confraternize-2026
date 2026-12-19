import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Maximize2, MonitorUp, PartyPopper, RotateCcw, Trash2, X } from "lucide-react";
import {
  botaoPrimario,
  cartao,
  db,
  entrada,
  GRUPOS,
  NOME_GRUPO,
  SEM_SETOR,
  type Grupo,
  estaPresente,
  type Inscricao,
} from "@/components/admin/comum";
import {
  CANAL_ESPELHO,
  canalRemotoDoEspelho,
  codigoDoEspelho,
  enderecoDoEspelho,
  PULSO_ESPELHO_MS,
  PalcoSorteio,
  type EstadoEspelho,
  type MensagemEspelho,
} from "@/components/admin/EspelhoSorteio";

type Publico = "principal" | "reserva" | "todos";
type Sexo = "todos" | "F" | "M";
const NOME_SEXO: Record<Sexo, string> = {
  todos: "Feminino e masculino",
  F: "Feminino",
  M: "Masculino",
};

/** Onde os sorteados ficam guardados neste navegador, para não sumirem ao recarregar. */
const CHAVE_SORTEADOS = "confra2026:sorteados";
/** Prêmio cadastrado pelo admin: nome, quantidade e a regra de quem concorre. */
type Premio = {
  id: string;
  nome: string;
  quantidade: number;
  /** Lista vazia quer dizer todas as empresas. */
  empresas: Grupo[];
  /** Lista vazia quer dizer todos os setores. */
  setores: string[];
  sexo: Sexo;
  /** Divide os sorteados igualmente entre as empresas que concorrem. */
  por_empresa: boolean;
};

type Guardado = { id: string; premio: string | null };

function lerGuardados(): Guardado[] {
  try {
    const dados: unknown = JSON.parse(localStorage.getItem(CHAVE_SORTEADOS) ?? "[]");
    return Array.isArray(dados)
      ? dados.filter((d): d is Guardado => typeof (d as Guardado | null)?.id === "string")
      : [];
  } catch {
    return [];
  }
}

/** Quantidades prontas para sortear de uma vez; outro valor é digitado. */
const QUANTIDADES = [1, 3, 4, 5, 10];
const QUANTIDADE_MAXIMA = 500;

/** Índice aleatório sem viés perceptível, com o gerador seguro do navegador. */
function indiceAleatorio(tamanho: number): number {
  const aleatorio = new Uint32Array(1);
  crypto.getRandomValues(aleatorio);
  return (aleatorio[0] ?? 0) % tamanho;
}

/** Escolhe `quantos` itens diferentes da lista, sem repetir ninguém. */
function amostra<T>(lista: T[], quantos: number): T[] {
  const copia = [...lista];
  const total = Math.min(quantos, copia.length);
  for (let i = 0; i < total; i += 1) {
    const j = i + indiceAleatorio(copia.length - i);
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia.slice(0, total);
}

/**
 * Sorteia dividindo igualmente entre as empresas: a cada nome, a vez é de uma
 * das empresas que menos ganharam até ali (o empate se resolve na sorte).
 * `jaGanharam` traz quantos cada empresa já levou em rodadas anteriores.
 */
function amostraPorEmpresa(
  lista: Inscricao[],
  quantos: number,
  jaGanharam: Partial<Record<Grupo, number>>,
): Inscricao[] {
  const filas = new Map<Grupo, Inscricao[]>();
  for (const pessoa of lista) {
    filas.set(pessoa.grupo, [...(filas.get(pessoa.grupo) ?? []), pessoa]);
  }
  const ganhos = new Map<Grupo, number>([...filas.keys()].map((g) => [g, jaGanharam[g] ?? 0]));
  const escolhidos: Inscricao[] = [];
  while (escolhidos.length < quantos) {
    const comGente = [...filas.entries()].filter(([, fila]) => fila.length > 0);
    if (comGente.length === 0) break;
    const menor = Math.min(...comGente.map(([g]) => ganhos.get(g) ?? 0));
    const daVez = comGente.filter(([g]) => (ganhos.get(g) ?? 0) === menor);
    const [grupo, fila] = daVez[indiceAleatorio(daVez.length)] as [Grupo, Inscricao[]];
    const [pessoa] = fila.splice(indiceAleatorio(fila.length), 1);
    if (!pessoa) break;
    escolhidos.push(pessoa);
    ganhos.set(grupo, (ganhos.get(grupo) ?? 0) + 1);
  }
  return escolhidos;
}

export function Sorteio({
  principal,
  reserva,
  setores,
}: {
  principal: Inscricao[];
  reserva: Inscricao[];
  setores: string[];
}) {
  const [publico, setPublico] = useState<Publico>("principal");
  /** Empresas marcadas; nenhuma marcada vale como todas. */
  const [empresas, setEmpresas] = useState<Grupo[]>([]);
  const [sexo, setSexo] = useState<Sexo>("todos");
  /** Setores marcados; nenhum marcado vale como todos. */
  const [setoresMarcados, setSetoresMarcados] = useState<string[]>([]);
  const [semRepetir, setSemRepetir] = useState(true);
  /** Divide os sorteados igualmente entre as empresas que concorrem. */
  const [porEmpresa, setPorEmpresa] = useState(true);
  const [ganhadores, setGanhadores] = useState<Inscricao[]>([]);
  /** Prêmio escolhido na lista de prêmios; nulo no sorteio livre. */
  const [premio, setPremio] = useState<Premio | null>(null);
  /** Prêmio de cada sorteado (pelo id da inscrição). */
  const [premioDe, setPremioDe] = useState<Record<string, string>>({});
  const [premios, setPremios] = useState<Premio[]>([]);
  const [novoNome, setNovoNome] = useState("");
  const [novaQuantidade, setNovaQuantidade] = useState("1");
  const [avisoPremio, setAvisoPremio] = useState("");
  const [salvandoPremio, setSalvandoPremio] = useState(false);

  useEffect(() => {
    void db
      .from("sorteio_premios")
      .select("id, nome, quantidade, empresas, setores, sexo, por_empresa")
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) setAvisoPremio("Não foi possível carregar os prêmios.");
        else setPremios((data ?? []) as Premio[]);
      });
  }, []);

  /** Guarda um prêmio novo com a regra que está marcada nos filtros agora. */
  async function salvarPremio(e: React.FormEvent) {
    e.preventDefault();
    const nome = novoNome.trim();
    const n = Math.floor(Number(novaQuantidade));
    if (nome.length < 2) {
      setAvisoPremio("Escreva o nome do prêmio.");
      return;
    }
    if (!Number.isFinite(n) || n < 1 || n > QUANTIDADE_MAXIMA) {
      setAvisoPremio("Informe quantos prêmios são.");
      return;
    }
    setAvisoPremio("");
    setSalvandoPremio(true);
    const { data, error } = await db
      .from("sorteio_premios")
      .insert({
        nome,
        quantidade: n,
        empresas: empresasAtivas,
        setores: setoresAtivos,
        sexo,
        por_empresa: porEmpresa,
      })
      .select("id, nome, quantidade, empresas, setores, sexo, por_empresa")
      .single();
    setSalvandoPremio(false);
    if (error || !data) {
      setAvisoPremio("Não foi possível salvar o prêmio.");
      return;
    }
    setPremios((atual) => [...atual, data as Premio]);
    setNovoNome("");
    setNovaQuantidade("1");
    escolherPremio(data as Premio);
  }

  async function apagarPremio(p: Premio) {
    if (!window.confirm(`Apagar o prêmio "${p.nome}"? Os sorteados continuam na lista.`)) return;
    const { error } = await db.from("sorteio_premios").delete().eq("id", p.id);
    if (error) {
      setAvisoPremio("Não foi possível apagar o prêmio.");
      return;
    }
    setPremios((atual) => atual.filter((x) => x.id !== p.id));
    if (premio?.id === p.id) setPremio(null);
  }

  /** A regra do prêmio por extenso, para o botão. */
  const regraDe = (p: Premio) =>
    [
      p.empresas.length === 0
        ? "Todas as empresas"
        : p.empresas.map((g) => NOME_GRUPO[g]).join(" + "),
      p.setores.length === 0 ? "todos os setores" : p.setores.join(" + "),
      p.sexo === "todos" ? null : NOME_SEXO[p.sexo].toLowerCase(),
      p.por_empresa ? "dividido entre as empresas" : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const restaurado = useRef(false);

  // Recupera os sorteados guardados neste navegador assim que a lista chega.
  useEffect(() => {
    if (restaurado.current || principal.length + reserva.length === 0) return;
    restaurado.current = true;
    const guardados = lerGuardados();
    if (guardados.length === 0) return;
    const porId = new Map([...principal, ...reserva].map((i) => [i.id, i]));
    const pessoas: Inscricao[] = [];
    const nomes: Record<string, string> = {};
    for (const g of guardados) {
      const pessoa = porId.get(g.id);
      if (!pessoa) continue;
      pessoas.push(pessoa);
      if (g.premio) nomes[g.id] = g.premio;
    }
    setGanhadores(pessoas);
    setPremioDe(nomes);
  }, [principal, reserva]);

  useEffect(() => {
    if (!restaurado.current) return;
    try {
      localStorage.setItem(
        CHAVE_SORTEADOS,
        JSON.stringify(ganhadores.map((g) => ({ id: g.id, premio: premioDe[g.id] ?? null }))),
      );
    } catch {
      // Sem espaço ou navegação privada: o sorteio segue, só não fica guardado
    }
  }, [ganhadores, premioDe]);

  function escolherPremio(p: Premio | null) {
    setPremio(p);
    setSorteados([]);
    if (!p) return;
    setPublico("principal");
    setEmpresas(p.empresas);
    setSetoresMarcados(p.setores);
    setSexo(p.sexo);
    setSemRepetir(true);
    setPorEmpresa(p.por_empresa);
    const faltam = Math.max(1, p.quantidade - jaSairam(p));
    setQuantidade(faltam);
    setOutraQuantidade(QUANTIDADES.includes(faltam) ? "" : String(faltam));
  }

  /** Quantos já foram sorteados para este prêmio. */
  const jaSairam = (p: Premio) => ganhadores.filter((g) => premioDe[g.id] === p.nome).length;
  /** Quem saiu na última rodada (um ou vários, conforme a quantidade). */
  const [sorteados, setSorteados] = useState<Inscricao[]>([]);
  const [quantidade, setQuantidade] = useState(1);
  /** Texto do campo "outro valor"; vazio quando vale um dos botões. */
  const [outraQuantidade, setOutraQuantidade] = useState("");
  /** Nome que passa na tela enquanto o sorteio "gira". */
  const [girando, setGirando] = useState<string | null>(null);
  const temporizador = useRef<number | null>(null);
  /** Tela exclusiva para espelhar no telão: só o palco, em tela cheia. */
  const [telao, setTelao] = useState(false);
  const palcoTelao = useRef<HTMLDivElement | null>(null);

  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearInterval(temporizador.current);
    },
    [],
  );

  const setorDe = (i: Inscricao) => (i.setor && setores.includes(i.setor) ? i.setor : SEM_SETOR);

  const daLista = useMemo(
    () =>
      publico === "principal"
        ? principal
        : publico === "reserva"
          ? reserva
          : [...principal, ...reserva],
    [principal, reserva, publico],
  );
  /** Só concorre quem fez check-in na recepção: quem não veio fica de fora. */
  const presentes = useMemo(() => daLista.filter(estaPresente), [daLista]);
  const ausentes = daLista.length - presentes.length;
  /** Quem o admin tirou do sorteio não concorre a nada (segue no check-in). */
  const base = useMemo(() => presentes.filter((i) => !i.fora_do_sorteio), [presentes]);
  const foraDoSorteio = presentes.length - base.length;

  // Os filtros só oferecem o que existe: empresas com gente na lista escolhida
  // e, dentro da empresa, os setores que têm alguém.
  const empresasDisponiveis = useMemo(
    () => GRUPOS.filter((g) => base.some((i) => i.grupo === g)),
    [base],
  );
  const empresasAtivas = empresas.filter((g) => empresasDisponiveis.includes(g));
  const naEmpresa = (i: Inscricao) =>
    empresasAtivas.length === 0 || empresasAtivas.includes(i.grupo);
  const alternarEmpresa = (g: Grupo) =>
    setEmpresas((atual) => (atual.includes(g) ? atual.filter((x) => x !== g) : [...atual, g]));

  const setoresDisponiveis = useMemo(() => {
    const comGente = new Set(base.filter(naEmpresa).map(setorDe));
    return [...setores, SEM_SETOR].filter((s) => comGente.has(s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, empresas, setores]);
  const setoresAtivos = setoresMarcados.filter((x) => setoresDisponiveis.includes(x));
  const noSetor = (i: Inscricao) =>
    setoresAtivos.length === 0 || setoresAtivos.includes(setorDe(i));
  const alternarSetor = (x: string) =>
    setSetoresMarcados((atual) =>
      atual.includes(x) ? atual.filter((y) => y !== x) : [...atual, x],
    );

  const participantes = useMemo(() => {
    const jaSorteados = new Set(ganhadores.map((g) => g.id));
    return base.filter((i) => {
      if (!naEmpresa(i)) return false;
      if (!noSetor(i)) return false;
      if (sexo !== "todos" && i.sexo !== sexo) return false;
      if (semRepetir && jaSorteados.has(i.id)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, empresas, setoresMarcados, sexo, semRepetir, ganhadores, setores]);

  /** Com filtro de sexo, quem está sem sexo definido fica de fora: avisa quantos. */
  const semSexo =
    sexo === "todos" ? 0 : base.filter((i) => naEmpresa(i) && noSetor(i) && !i.sexo).length;

  /** Quantos saem de fato: nunca mais do que há participando. */
  const quantos = Math.min(quantidade, participantes.length);

  function sortear() {
    if (participantes.length === 0 || girando !== null) return;
    // Na divisão por empresa conta quem já ganhou este prêmio (ou, no sorteio
    // livre, todos os sorteados), para as rodadas seguintes compensarem.
    const jaGanharam: Partial<Record<Grupo, number>> = {};
    for (const g of ganhadores) {
      if (premio && premioDe[g.id] !== premio.nome) continue;
      jaGanharam[g.grupo] = (jaGanharam[g.grupo] ?? 0) + 1;
    }
    const escolhidos = porEmpresa
      ? amostraPorEmpresa(participantes, quantos, jaGanharam)
      : amostra(participantes, quantos);
    if (escolhidos.length === 0) return;
    const concluir = () => {
      setGirando(null);
      setSorteados(escolhidos);
      // A lista mostra o mais recente em cima
      setGanhadores((atual) => [...[...escolhidos].reverse(), ...atual]);
      if (premio) {
        setPremioDe((atual) => ({
          ...atual,
          ...Object.fromEntries(escolhidos.map((e) => [e.id, premio.nome])),
        }));
      }
    };
    const semAnimacao =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (semAnimacao || participantes.length <= escolhidos.length) {
      concluir();
      return;
    }
    // Os nomes passam rápido por uns 2 segundos antes de revelar o sorteado
    setSorteados([]);
    let voltas = 0;
    temporizador.current = window.setInterval(() => {
      voltas += 1;
      setGirando(participantes[indiceAleatorio(participantes.length)]?.nome_completo ?? "");
      if (voltas >= 26) {
        if (temporizador.current !== null) window.clearInterval(temporizador.current);
        temporizador.current = null;
        concluir();
      }
    }, 80);
  }

  function abrirTelao() {
    setTelao(true);
  }

  function fecharTelao() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setTelao(false);
  }

  // Ao abrir, pede tela cheia ao navegador; se ele recusar, o palco ainda
  // cobre a janela inteira. Sair da tela cheia (Esc) fecha o telão.
  useEffect(() => {
    if (!telao) return;
    const palco = palcoTelao.current;
    let entrou = false;
    palco
      ?.requestFullscreen?.()
      .then(() => {
        entrou = true;
      })
      .catch(() => {});
    const aoMudar = () => {
      if (entrou && !document.fullscreenElement) setTelao(false);
    };
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, [telao]);

  // No telão: espaço ou Enter sorteia, Esc fecha.
  useEffect(() => {
    if (!telao) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        fecharTelao();
      } else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        sortear();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  const quemParticipa = [
    publico === "principal"
      ? "Lista principal"
      : publico === "reserva"
        ? "Cadastro reserva"
        : "Lista principal + reserva",
    empresasAtivas.length === 0
      ? "Todas as empresas"
      : empresasAtivas.map((g) => NOME_GRUPO[g]).join(" + "),
    setoresAtivos.length === 0 ? null : setoresAtivos.join(" + "),
    sexo === "todos" ? null : NOME_SEXO[sexo],
  ]
    .filter(Boolean)
    .join(" · ");

  const detalhe = (i: Inscricao) =>
    [NOME_GRUPO[i.grupo], i.setor && setores.includes(i.setor) ? i.setor : null]
      .filter(Boolean)
      .join(" · ");

  const rotuloPalco =
    girando !== null
      ? "Sorteando..."
      : sorteados.length > 1
        ? "Sorteados"
        : sorteados.length === 1
          ? "Sorteado"
          : premio
            ? `Sorteio: ${premio.nome}`
            : "Pronto para sortear";
  const tituloTelao = premio ? `Sorteio · ${premio.nome}` : "Sorteio";
  const noPalco = sorteados.map((s) => ({ id: s.id, nome: s.nome_completo, detalhe: detalhe(s) }));

  // Painel espelho: a tela do telão recebe o palco a cada mudança e, de
  // tempos em tempos, pede o estado de agora (o que também avisa que está lá).
  // Vai por dois caminhos: outra janela deste navegador e, pelo Supabase
  // Realtime, outro computador que abriu o endereço com o código.
  const estadoEspelho: EstadoEspelho = {
    titulo: tituloTelao,
    rotulo: rotuloPalco,
    girando,
    sorteados: noPalco,
  };
  const textoEspelho = JSON.stringify(estadoEspelho);
  const ultimoEspelho = useRef(estadoEspelho);
  ultimoEspelho.current = estadoEspelho;
  const canalEspelho = useRef<BroadcastChannel | null>(null);
  const [codigoEspelho] = useState(codigoDoEspelho);
  const enviarRemoto = useRef<((estado: EstadoEspelho) => void) | null>(null);
  const ultimoGiroRemoto = useRef(0);
  /** Hora do último pedido de um telão em outro computador. */
  const [telaoVistoEm, setTelaoVistoEm] = useState(0);
  const [agoraEspelho, setAgoraEspelho] = useState(() => Date.now());
  const [avisoEspelho, setAvisoEspelho] = useState("");

  useEffect(() => {
    if (typeof BroadcastChannel !== "function") return;
    const canal = new BroadcastChannel(CANAL_ESPELHO);
    canalEspelho.current = canal;
    canal.onmessage = (e: MessageEvent<MensagemEspelho>) => {
      if (e.data?.tipo === "pedir") {
        canal.postMessage({
          tipo: "estado",
          estado: ultimoEspelho.current,
        } satisfies MensagemEspelho);
      }
    };
    return () => {
      canalEspelho.current = null;
      canal.close();
    };
  }, []);

  useEffect(() => {
    let ligado = false;
    const canal = db.channel(canalRemotoDoEspelho(codigoEspelho), {
      config: { broadcast: { self: false } },
    });
    const enviar = (estado: EstadoEspelho) => {
      if (ligado) void canal.send({ type: "broadcast", event: "estado", payload: estado });
    };
    canal
      .on("broadcast", { event: "pedir" }, () => {
        setTelaoVistoEm(Date.now());
        enviar(ultimoEspelho.current);
      })
      .subscribe((situacao) => {
        ligado = situacao === "SUBSCRIBED";
        enviar(ultimoEspelho.current);
      });
    enviarRemoto.current = enviar;
    const relogio = window.setInterval(() => setAgoraEspelho(Date.now()), 2000);
    return () => {
      window.clearInterval(relogio);
      enviarRemoto.current = null;
      void db.removeChannel(canal);
    };
  }, [codigoEspelho]);

  useEffect(() => {
    const estado = JSON.parse(textoEspelho) as EstadoEspelho;
    canalEspelho.current?.postMessage({ tipo: "estado", estado } satisfies MensagemEspelho);
    // Pela internet, os nomes que giram vão mais espaçados para não passar do
    // limite de mensagens; o resultado sempre vai.
    if (estado.girando !== null) {
      if (Date.now() - ultimoGiroRemoto.current < 160) return;
      ultimoGiroRemoto.current = Date.now();
    }
    enviarRemoto.current?.(estado);
  }, [textoEspelho]);

  const telaoConectado = agoraEspelho - telaoVistoEm < PULSO_ESPELHO_MS * 3;
  const linkEspelho = enderecoDoEspelho(codigoEspelho);
  const linkSemCodigo = linkEspelho
    .slice(0, linkEspelho.lastIndexOf(codigoEspelho) - 1)
    .replace(/\?c$/, "")
    .replace(/^https?:\/\//, "");

  function abrirEspelho() {
    const janela = window.open(
      linkEspelho,
      "confra2026-sorteio-espelho",
      "popup,width=1280,height=720",
    );
    setAvisoEspelho(
      janela
        ? "Janela aberta: arraste para o telão e clique em Tela cheia."
        : "O navegador bloqueou a janela. Libere os pop-ups deste site e tente de novo.",
    );
  }

  async function copiarLinkEspelho() {
    try {
      await navigator.clipboard.writeText(linkEspelho);
      setAvisoEspelho("Link copiado. Abra no computador do telão.");
    } catch {
      setAvisoEspelho("Não deu para copiar. Selecione o link e copie à mão.");
    }
  }

  const rotuloBotao =
    quantidade > 1
      ? `Sortear ${quantos > 0 ? quantos : quantidade}`
      : sorteados.length > 0
        ? "Sortear de novo"
        : "Sortear";
  const contagem =
    participantes.length === 0
      ? "Ninguém participa com esses filtros."
      : `${participantes.length} ${participantes.length === 1 ? "pessoa participa" : "pessoas participam"}` +
        (quantidade > participantes.length ? ` — só dá para sortear ${participantes.length}` : "");

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        {/* Prêmios já preparados */}
        <section className={`${cartao} p-4`}>
          <p className="text-sm font-semibold text-foreground">Prêmios</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Clique no prêmio para deixar o sorteio pronto: quem concorre e quantos saem.
          </p>
          {premios.length > 0 && (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {premios.map((p) => {
                const ativo = premio?.id === p.id;
                const sairam = jaSairam(p);
                return (
                  <div
                    key={p.id}
                    className={`flex items-stretch rounded-lg border transition-colors ${
                      ativo ? "border-transparent bg-gold text-navy-deep" : "border-border"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => escolherPremio(ativo ? null : p)}
                      className={`min-w-0 flex-1 rounded-l-lg px-3 py-2.5 text-left ${
                        ativo ? "" : "text-foreground hover:bg-accent"
                      }`}
                    >
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {p.quantidade} × {p.nome}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums opacity-80">
                          {sairam >= p.quantidade ? "sorteado" : `${sairam} de ${p.quantidade}`}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs opacity-80">{regraDe(p)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void apagarPremio(p)}
                      aria-label={`Apagar o prêmio ${p.nome}`}
                      title="Apagar prêmio"
                      className="inline-flex w-9 shrink-0 items-center justify-center rounded-r-lg opacity-60 transition-opacity hover:opacity-100"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={salvarPremio} className="mt-4 border-t border-border pt-4">
            <p className="text-sm font-semibold text-foreground">Novo prêmio</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Marque abaixo quem concorre (empresas, setores, feminino ou masculino), escreva o nome
              e a quantidade e salve. A regra de agora é:{" "}
              <span className="font-medium text-foreground">{quemParticipa}</span>.
            </p>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2">
              <input
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
                placeholder="Nome do prêmio"
                aria-label="Nome do prêmio"
                maxLength={80}
                className={entrada}
              />
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={QUANTIDADE_MAXIMA}
                value={novaQuantidade}
                onChange={(e) => setNovaQuantidade(e.target.value)}
                aria-label="Quantidade do prêmio"
                title="Quantidade"
                className={entrada}
              />
              <button type="submit" disabled={salvandoPremio} className={botaoPrimario}>
                {salvandoPremio ? "Salvando…" : "Salvar prêmio"}
              </button>
            </div>
            {avisoPremio && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {avisoPremio}
              </p>
            )}
          </form>
        </section>

        {/* Quem participa */}
        <section className={`${cartao} p-4`}>
          <p className="text-sm font-semibold text-foreground">Quem participa</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <select
              value={publico}
              onChange={(e) => setPublico(e.target.value as Publico)}
              aria-label="Lista que participa"
              className={entrada}
            >
              <option value="principal">Lista principal</option>
              <option value="reserva">Cadastro reserva</option>
              <option value="todos">Lista principal + reserva</option>
            </select>
            <select
              value={sexo}
              onChange={(e) => setSexo(e.target.value as Sexo)}
              aria-label="Feminino ou masculino"
              className={entrada}
            >
              <option value="todos">Feminino e masculino</option>
              <option value="F">Só feminino</option>
              <option value="M">Só masculino</option>
            </select>
          </div>
          <p className="mt-4 text-sm font-semibold text-foreground">Empresas</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Marque uma ou mais para sortear juntas. Sem nenhuma marcada, participam todas.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {empresasDisponiveis.map((g) => {
              const ativa = empresasAtivas.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={ativa}
                  onClick={() => alternarEmpresa(g)}
                  className={`inline-flex h-10 items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors ${
                    ativa
                      ? "border-transparent bg-gold text-navy-deep"
                      : "border-border text-foreground hover:bg-accent"
                  }`}
                >
                  {NOME_GRUPO[g]}
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-sm font-semibold text-foreground">Setores</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Marque um ou mais para sortear juntos. Sem nenhum marcado, participam todos.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {setoresDisponiveis.map((x) => {
              const ativo = setoresAtivos.includes(x);
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => alternarSetor(x)}
                  className={`inline-flex h-10 items-center justify-center rounded-lg border px-3 text-sm font-medium transition-colors ${
                    ativo
                      ? "border-transparent bg-gold text-navy-deep"
                      : "border-border text-foreground hover:bg-accent"
                  }`}
                >
                  {x}
                </button>
              );
            })}
          </div>
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            Só concorre quem fez check-in na recepção:{" "}
            <strong className="font-semibold text-foreground">
              {presentes.length} {presentes.length === 1 ? "presente" : "presentes"}
            </strong>
            {ausentes > 0 &&
              ` · ${ausentes} ${ausentes === 1 ? "ausente fica" : "ausentes ficam"} de fora`}
            .
          </p>
          {foraDoSorteio > 0 && (
            <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              {foraDoSorteio} {foraDoSorteio === 1 ? "pessoa está" : "pessoas estão"} fora do
              sorteio e não {foraDoSorteio === 1 ? "concorre" : "concorrem"} (
              {presentes
                .filter((i) => i.fora_do_sorteio)
                .map((i) => i.nome_completo)
                .join(", ")}
              ). Para mudar, use o botão "No sorteio" na lista de inscrições.
            </p>
          )}
          {semSexo > 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {semSexo} {semSexo === 1 ? "pessoa está" : "pessoas estão"} sem sexo definido e
              {semSexo === 1 ? " fica" : " ficam"} de fora deste sorteio. Defina na lista de
              inscrições.
            </p>
          )}
          <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={semRepetir}
              onChange={(e) => setSemRepetir(e.target.checked)}
              className="size-4 accent-[var(--gold-deep)]"
            />
            Não repetir quem já foi sorteado
          </label>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={porEmpresa}
              onChange={(e) => setPorEmpresa(e.target.checked)}
              className="size-4 accent-[var(--gold-deep)]"
            />
            Dividir igualmente entre as empresas (um de cada, sem repetir empresa antes da hora)
          </label>

          <p className="mt-4 text-sm font-semibold text-foreground">Quantos sortear por vez</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {QUANTIDADES.map((q) => {
              const ativo = outraQuantidade === "" && quantidade === q;
              return (
                <button
                  key={q}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => {
                    setQuantidade(q);
                    setOutraQuantidade("");
                  }}
                  className={`inline-flex h-10 min-w-10 items-center justify-center rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors ${
                    ativo
                      ? "border-transparent bg-gold text-navy-deep"
                      : "border-border text-foreground hover:bg-accent"
                  }`}
                >
                  {q}
                </button>
              );
            })}
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={QUANTIDADE_MAXIMA}
              value={outraQuantidade}
              onChange={(e) => {
                const texto = e.target.value;
                setOutraQuantidade(texto);
                const n = Math.floor(Number(texto));
                if (texto !== "" && Number.isFinite(n) && n >= 1) {
                  setQuantidade(Math.min(n, QUANTIDADE_MAXIMA));
                } else {
                  setQuantidade(1);
                }
              }}
              placeholder="Outro valor"
              aria-label="Outra quantidade para sortear"
              className={`${entrada} w-32`}
            />
          </div>
        </section>

        {/* Palco do sorteio */}
        <section className="rounded-xl bg-navy-deep px-5 py-10 text-center text-primary-foreground sm:py-14">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-gold">
            {rotuloPalco}
          </p>
          <div
            className="mt-5 flex min-h-[8.5rem] flex-col items-center justify-center"
            aria-live="polite"
          >
            {girando !== null ? (
              <p className="font-display text-[clamp(2rem,6vw,3.75rem)] leading-tight text-primary-foreground/50">
                {girando}
              </p>
            ) : sorteados.length === 1 && sorteados[0] ? (
              <>
                <p className="font-display text-[clamp(2.25rem,7vw,4.5rem)] leading-[1.05] text-gold">
                  {sorteados[0].nome_completo}
                </p>
                <p className="mt-3 text-sm text-primary-foreground/70">{detalhe(sorteados[0])}</p>
              </>
            ) : sorteados.length > 1 ? (
              <ol
                className={`grid w-full gap-x-8 gap-y-4 text-left ${
                  sorteados.length > 5 ? "sm:grid-cols-2" : "max-w-xl"
                }`}
              >
                {sorteados.map((s, n) => (
                  <li key={s.id} className="flex items-baseline gap-3">
                    <span className="w-7 shrink-0 text-right text-sm font-semibold tabular-nums text-primary-foreground/50">
                      {n + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-[clamp(1.25rem,3vw,2rem)] leading-tight text-gold [overflow-wrap:anywhere]">
                        {s.nome_completo}
                      </p>
                      <p className="mt-0.5 text-xs text-primary-foreground/70">{detalhe(s)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="max-w-sm text-sm text-primary-foreground/60">
                Escolha quem participa e clique em sortear. O nome aparece aqui, grande, para
                mostrar no telão.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={sortear}
            disabled={participantes.length === 0 || girando !== null}
            className="mt-6 inline-flex h-12 items-center justify-center gap-2.5 rounded-lg bg-gold px-8 text-base font-semibold text-navy-deep transition-transform hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
          >
            <PartyPopper className="size-5" aria-hidden="true" />
            {rotuloBotao}
          </button>
          <p className="mt-4 text-xs text-primary-foreground/50">{contagem}</p>
          <button
            type="button"
            onClick={abrirTelao}
            className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/20 px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-white/10"
          >
            <Maximize2 className="size-4" aria-hidden="true" />
            Tela cheia aqui
          </button>
          <div className="mx-auto mt-6 max-w-lg rounded-lg border border-white/15 px-4 py-4 text-left">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary-foreground">Telão em outra tela</p>
              <span
                role="status"
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  telaoConectado ? "text-emerald-300" : "text-primary-foreground/50"
                }`}
              >
                <span
                  className={`size-2 rounded-full ${telaoConectado ? "bg-emerald-400" : "bg-white/30"}`}
                  aria-hidden="true"
                />
                {telaoConectado ? "Telão conectado" : "Nenhum telão conectado"}
              </span>
            </div>
            <p className="mt-1 text-xs text-primary-foreground/60">
              No computador que transmite para o telão, abra o link abaixo. Ele mostra só o painel
              do sorteio e acompanha o que você fizer aqui, sem precisar de login.
            </p>
            <p className="mt-3 select-all break-all rounded-md bg-white/10 px-3 py-2 text-sm text-gold">
              {linkEspelho}
            </p>
            <p className="mt-2 text-xs text-primary-foreground/60">
              Ou abra só {linkSemCodigo} e digite o código{" "}
              <span className="font-semibold tracking-[0.2em] text-primary-foreground">
                {codigoEspelho}
              </span>
              .
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copiarLinkEspelho()}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-gold/60 px-3.5 text-sm font-medium text-gold transition-colors hover:bg-white/10"
              >
                <Copy className="size-4" aria-hidden="true" />
                Copiar link
              </button>
              <button
                type="button"
                onClick={abrirEspelho}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/20 px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-white/10"
              >
                <MonitorUp className="size-4" aria-hidden="true" />
                Abrir em outra janela deste computador
              </button>
            </div>
            {avisoEspelho && (
              <p className="mt-2 text-xs text-primary-foreground/70" role="status">
                {avisoEspelho}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Ganhadores desta sessão */}
      <section className={`${cartao} self-start`}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Sorteados</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Ficam guardados neste navegador até limpar.
            </p>
          </div>
          {ganhadores.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm("Limpar a lista de sorteados?")) return;
                setGanhadores([]);
                setPremioDe({});
                setSorteados([]);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Limpar
            </button>
          )}
        </div>
        {ganhadores.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            Nenhum sorteio ainda.
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {ganhadores.map((g, n) => (
              <li key={`${g.id}-${n}`} className="flex items-center gap-3 px-4 py-2.5">
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-gold text-xs font-semibold tabular-nums text-navy-deep">
                  {ganhadores.length - n}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{g.nome_completo}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[premioDe[g.id], detalhe(g)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGanhadores((atual) => atual.filter((_, i) => i !== n));
                    setPremioDe(({ [g.id]: _tirado, ...resto }) => resto);
                  }}
                  aria-label={`Tirar ${g.nome_completo} dos sorteados`}
                  title="Tirar da lista (volta a participar)"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {telao && (
        <div
          ref={palcoTelao}
          role="dialog"
          aria-modal="true"
          aria-label="Sorteio no telão"
          className="fixed inset-0 z-50 flex flex-col bg-navy-deep text-primary-foreground"
        >
          <header className="flex items-start justify-between gap-4 px-[4vw] pt-[4vh]">
            <div>
              <p className="text-[clamp(0.75rem,1.2vw,1.25rem)] font-semibold uppercase tracking-[0.35em] text-gold">
                Confraternização 2026
              </p>
              <p className="mt-1 font-display text-[clamp(1.5rem,3.2vw,3.5rem)] leading-none">
                {tituloTelao}
              </p>
            </div>
            <button
              type="button"
              onClick={fecharTelao}
              aria-label="Fechar o telão"
              title="Fechar (Esc)"
              className="inline-flex size-10 items-center justify-center rounded-full text-primary-foreground/40 transition-colors hover:bg-white/10 hover:text-primary-foreground"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </header>

          <PalcoSorteio rotulo={rotuloPalco} girando={girando} sorteados={noPalco} />

          <footer className="flex flex-col items-center gap-[1.5vh] px-[4vw] pb-[4vh]">
            <button
              type="button"
              onClick={sortear}
              disabled={participantes.length === 0 || girando !== null}
              className="inline-flex h-[clamp(3rem,7vh,5rem)] items-center justify-center gap-3 rounded-xl bg-gold px-[clamp(2rem,5vw,5rem)] text-[clamp(1rem,2vw,2rem)] font-semibold text-navy-deep transition-transform hover:-translate-y-px active:translate-y-0 disabled:opacity-50"
            >
              <PartyPopper className="size-[1.2em]" aria-hidden="true" />
              {rotuloBotao}
            </button>
            <p className="text-[clamp(0.75rem,1.1vw,1.125rem)] text-primary-foreground/50">
              {quemParticipa} · {contagem.replace(/^N/, "n").replace(/\.$/, "")}
              {ganhadores.length > 0 &&
                ` · ${ganhadores.length} já ${ganhadores.length === 1 ? "sorteado" : "sorteados"}`}
            </p>
          </footer>
        </div>
      )}
    </div>
  );
}
