# Mesa Solana multiagente

Mesa de trading para memecoins de Solana con 13 agentes, paper trading por defecto y ejecución live no custodial.

## Arranque

```bash
npm install
npm test
npm run dev
```

La mesa abre en modo DEMO con `$1,000,000.00`. Los presets incluyen `$5` y `$10` para probar Micro-Capital Guard.

## Modos

- **DEMO**: datos públicos de DexScreener cuando responden, más un simulador que mantiene velas, libro, cinta y decisiones. No hace falta ninguna clave.
- **LIVE**: la wallet (Phantom, Solflare o Backpack) firma en el navegador. El servidor solo construye la transacción sin firmar vía PumpPortal o Jupiter. Fomo no ofrece API de ejecución: las lecturas usan `PUMPFOMO_API_KEY` y los swaps van on-chain a los pools que Fomo usa.
- **Solo bajo mi orden**: al entrar en LIVE los bots quedan `BLOQUEADOS` y solo analizan. Autorizarlos pide confirmación; bloquearlos es un clic. Una propuesta real espera en **Pendientes de tu orden** y no se firma hasta **Ejecutar orden real**. **Pedir propuesta ahora** pide una evaluación cuando tú lo ordenas.

## Agentes

`NEWS`, `CHIEF`, `SCOUT`, `RUG`, `WHALE`, `SNIPER`, `RISK`, `EXIT`, `SHILL`, `SIGNAL`, `JOURNAL`, `CASHFLOW`, `COMPOUND`.

`NEWS` corre primero en cada ciclo y reparte un `NewsBrief` (régimen, catalizadores y flags por token) antes de cualquier voto. Un titular CRITICAL negativo hace que `RISK` vete nuevas entradas y que `EXIT` ajuste los trails. `RISK` tiene veto absoluto. Los skills del desk HyperGrok están mapeados sobre estos roles.

## Variables

- `SOLANA_RPC_URL`
- `PUMPFOMO_API_KEY`
- `JUPITER_API_KEY`
- `CRYPTOPANIC_API_KEY`

El botón **Conectar cuentas** abre el hub de Phantom, Solflare, Backpack, wallet solo lectura, pump.fun, Fomo, RPC y feeds de noticias. Las claves privadas nunca se guardan.
