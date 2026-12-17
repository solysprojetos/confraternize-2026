// Prêmios do sorteio da Confraternização 2026, já com quem concorre a cada um.
// Na aba Sorteio, clicar num prêmio ajusta os filtros e a quantidade de uma vez.
// Para incluir um prêmio, acrescente uma linha: lista vazia em empresas ou
// setores quer dizer "todos"; sexo é "F", "M" ou "todos".

export type Premio = {
  nome: string;
  quantidade: number;
  /** Como o público aparece na tabela de prêmios. */
  quemRecebe: string;
  empresas: ("sgroup" | "solys" | "grupo_support" | "parceiros" | "convidados")[];
  setores: string[];
  sexo: "todos" | "F" | "M";
};

export const premios: Premio[] = [
  {
    nome: "Televisor",
    quantidade: 3,
    quemRecebe: "Colaboradores do administrativo geral",
    empresas: [],
    setores: ["Administrativo"],
    sexo: "todos",
  },
  {
    nome: "Telefone",
    quantidade: 2,
    quemRecebe: "Colaboradores do administrativo geral",
    empresas: [],
    setores: ["Administrativo"],
    sexo: "todos",
  },
  {
    nome: "Relógio feminino",
    quantidade: 5,
    quemRecebe: "Consultoras e coordenadoras",
    empresas: [],
    setores: ["Consultor", "Coordenador"],
    sexo: "F",
  },
];
