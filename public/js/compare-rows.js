// A row for every detail that one of them has. What most of them have comes first.
export function rowsOf(chosen) {
  const names = chosen.flatMap(({ details }) => details.map(({ name }) => name));
  const times = (name) => names.filter((other) => other === name).length;
  return [...new Set(names)].filter((name) => name !== "Photo").sort((a, b) => times(b) - times(a)).map((name) => [name, chosen.map(({ details }) => details.find((detail) => detail.name === name)?.value)]);
}
