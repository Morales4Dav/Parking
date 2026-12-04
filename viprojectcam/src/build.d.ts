declare const __BUILD__: string;
/** true cuando se compila para el servidor (usuarios reales, API). */
declare const __SERVER__: boolean;
declare module 'virtual:embedded-catalog' {
  const data: unknown[] | null;
  export default data;
}
declare module 'virtual:embedded-nvr' {
  const data: unknown[] | null;
  export default data;
}
