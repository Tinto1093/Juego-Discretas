# Workflow del Motor Web — *How to Sell Mushrooms Online*

## 1. Modo Ponytail Activo (`full`)
- Sigue la skill `.agents/skills/ponytail/SKILL.md` (nivel `full` por defecto, salvo que el usuario indique `lite`, `ultra` u `off`) para toda tarea de código en este motor:
  - Antes de editar, ubica llamadores, tests y exports afectados en `src/core/graph/`, `src/simulation/`, `src/render/` y `src/ui/`.
  - Aplica el cambio mínimo completo reutilizando las utilidades y estructuras existentes, manteniendo **cero dependencias en runtime** y sin crear abstracciones especulativas.
  - Cuando dejes un atajo con límite conocido, documéntalo en una línea con `shortcut: <límite>, <cuándo escalar>`.
  - Cierra toda lógica nueva no trivial con pruebas unitarias en `tests/` (`npm test` y `npm run build` en verde).

## 2. Skills del Motor Disponibles en `.agents/skills/`
- **`vitest`** (`.agents/skills/vitest/SKILL.md`): consultar al redactar o refactorizar pruebas en `tests/`.
- **`vite`** (`.agents/skills/vite/SKILL.md`): consultar para configuración de build (`vite.config.ts`), assets estáticos en `public/` o empaquetado.
- **`game-engine`** (`.agents/skills/game-engine/SKILL.md`): consultar para patrones de bucle 2D (`requestAnimationFrame`), colisiones, tilemaps y render Canvas 2D (ignorando recomendaciones de frameworks externos como Phaser/Three.js, ya que el proyecto usa Canvas 2D puro).

## 3. Regla de Seguridad para Nuevas Skills
- Antes de agregar cualquier skill nueva adicional a `.agents/skills/`, auditarla obligatoriamente con `.agents/skills/skill-inspector/SKILL.md` y reportar su veredicto (`APPROVE` / `CAUTION` / `REJECT`).
