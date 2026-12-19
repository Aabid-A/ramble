# Coding standards

Read during **review**, not while building. The reviewer checks the diff
against this file. Keep it for judgement calls only: anything a tool can check
(formatting, banned imports, file locations, types) belongs in `scripts/check.sh`
as a lint rule, test or check, not here.

When a reviewer misses a mistake, add a rule here or, better, a check.
When a rule stops mattering, delete it.

## Project rules

Already enforced, so not repeated here: strict TypeScript (`tsconfig.json`),
the Next.js and TypeScript lint rules (`eslint.config.mjs`), Prettier
formatting, and unit tests (`vitest`). All run in `scripts/check.sh`.

**Types**
- No `any` and no `as` casts to silence the compiler. Parse outside data
  (`gh` output, request bodies, file contents) into a typed shape at the edge,
  then pass the typed value inward.
- Model closed sets as string unions, not free strings.

**Server and client**
- Components are server components by default. Add `"use client"` only for state,
  effects or browser APIs, and keep that component as small as it can be.
- Browser code never imports server-only modules and never sees secrets.

**Side effects**
- Anything that shells out (`gh`, local binaries), reads or writes files or
  calls the network lives in `src/lib` modules, not in components. Route
  handlers and server actions call them.
- Run binaries with `execFile` and an argument array, never a shell string
  built from user or voice input.
- Wrap each external call once, with a typed result, so tests can replace it.

**Errors**
- Handle an error where something can be done about it. Otherwise let it
  propagate; never swallow it with an empty `catch`.
- Failures a person can act on (`gh` missing, not signed in, repo not found)
  reach the UI as a plain message with the next step.
- Never log tokens or full command output that might contain them.

**Other**
- Domain terms in code match `GLOSSARY.md` exactly.
- Every new `src/lib` module has a test through its public interface.

## Earn every line

A new abstraction should remove duplication or enforce a boundary the task needs.
Ask what breaks if a one-caller wrapper, an unused export or a speculative option
is removed. Keep comments that explain a constraint or decision.
Tie claims about fixes or speed to a named test, capture or measurement.

## Baseline smells (always on, always judgement calls)

A project rule above always wins over this list. Report these as "possible X",
never as hard failures, and skip anything tooling already catches.

- **Mysterious name**: a name that doesn't say what it does or holds. Rename it.
- **Duplicated code**: the same logic in more than one place. Extract and share.
- **Feature envy**: a function that uses another module's data more than its own. Move it.
- **Data clumps**: the same few values always passed together. Make them one type.
- **Primitive obsession**: a string or number standing in for a domain concept. Give it a type.
- **Repeated switches**: the same `switch`/`if` chain on one type in several places. Use one map or polymorphism.
- **Shotgun surgery**: one change forces edits in many files. Gather what changes together.
- **Divergent change**: one file edited for unrelated reasons. Split it.
- **Speculative generality**: options, hooks or abstractions the spec didn't ask for. Delete them.
- **Message chains**: `a.b().c().d()` that callers shouldn't depend on. Hide behind one call.
- **Middle man**: a function or class that only passes calls on. Call the target directly.
- **Swallowed errors, sleeps and retries added to make a test pass**: special cases
  hiding a design problem. Fix the cause.

The smell list is adapted from Matt Pocock's `code-review` skill (MIT), after
Fowler's *Refactoring*, chapter 3.
