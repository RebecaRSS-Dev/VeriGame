# VeriGame (Android APK Offline)

Jogo educativo interativo de **Sistemas Digitais (IF675)** com visual clássico **MS Paint (Windows 95/98)**, 100% offline — Autoria: **rrss@cin.ufpe.br**.

## Conteúdo Incluído
- **13 Fases de Máquinas de Estados Finitos (FSM + Verilog em Blocos)**: Debouncing (4 MHz/30 ms, 8 MHz/20 ms, 5 MHz/10 ms), Semáforo 60 MHz, Contador 4 s com pulso de Reset, ECU Automotiva, Controlador de Ar-Condicionado com Histerese, Protocolo Serial, Múltiplos de 3 e 5, Divisores de Frequência, Detector de Pulsos de Largura 2 e Contador Condicional.
- **13 Fases de Bancada de Flip-Flops JK e Portas Lógicas**: Contadores crescente, decrescente, reversível (X), limites com NAND em CLR/PRESET (0–5, 1–5, 0–9, 0–8, 7–11, 0–47, 0–61), Divisor 64 Hz → 16/2/1 Hz, Shift Right / Divisor por 4 e Detector de Pulso `0→1→0`.
- **Modo Dinâmico**: sorteia novos clocks, tempos, limites e padrões binários para treino infinito.
- **Validação por Simulação (Testbench)**: aceita variações válidas (2 ou 3 blocos `always`, Moore ou Mealy, nomes livres de estados/variáveis, 4/5/6 estados no debouncing, leituras equivalentes em JK) e reprova saídas proibidas, ciclos errados, falta de reset, `=` em bloco sequencial e `CLR=0`/`PR=0` simultâneos.

## Como gerar o APK de graça (sem Android Studio)
1. Crie um repositório no **GitHub** (pode ser privado ou público).
2. Envie todos os arquivos deste `.zip` para a branch `main` (mantenha a pasta oculta `.github/workflows/build-apk.yml`).
3. Acesse a aba **Actions** no GitHub → clique em **Build VeriGame Android APK** → aguarde o check verde (~3 min).
4. Role até **Artifacts** e baixe `VeriGame-debug-apk`.
5. Extraia `app-debug.apk`, transfira para o celular Android (Moto G) e instale.

## Testar direto no navegador (PC ou celular)
Basta abrir o arquivo `www/index.html` em qualquer navegador moderno.
