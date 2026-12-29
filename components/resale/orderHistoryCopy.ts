const en = {
  all: "All orders",
  buyer: "Purchases",
  seller: "Sales",
  search: "Event, venue or city",
  status: "Status",
  any: "All statuses",
  active: "In progress",
  claims: "Open claims",
  closed: "Paid out or refunded",
  apply: "Search",
  reset: "See all orders",
  empty: "No orders match these filters.",
  next: "Next",
  previous: "Previous",
  page: "Page",
}

const es: typeof en = {
  all: "Todo",
  buyer: "Compras",
  seller: "Ventas",
  search: "Evento, recinto o ciudad",
  status: "Estado",
  any: "Todos los estados",
  active: "En curso",
  claims: "Reclamos abiertos",
  closed: "Pagadas al vendedor o reembolsadas",
  apply: "Buscar",
  reset: "Ver todas las operaciones",
  empty: "No hay operaciones que coincidan con estos filtros.",
  next: "Siguiente",
  previous: "Anterior",
  page: "Página",
}

const pt: typeof en = {
  all: "Tudo",
  buyer: "Compras",
  seller: "Vendas",
  search: "Evento, local ou cidade",
  status: "Status",
  any: "Todos os status",
  active: "Em andamento",
  claims: "Reclamações abertas",
  closed: "Pagas ao vendedor ou reembolsadas",
  apply: "Buscar",
  reset: "Ver todas as transações",
  empty: "Nenhuma transação corresponde aos filtros.",
  next: "Próxima",
  previous: "Anterior",
  page: "Página",
}

export function orderHistoryCopy(locale: string) {
  if (locale.startsWith("pt")) return pt
  return locale.startsWith("es") ? es : en
}
