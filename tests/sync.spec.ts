import { test, expect } from "@playwright/test";
import { reserve, finish, changeRegistry, earliest } from "../lib/sync-state";
import { type Registry } from "../lib/sync-types";
const t = Date.parse("2027-01-15T03:00:00.000Z");
const flow = {
  title: "Ensayo",
  kind: "flow" as const,
  data: {
    steps: [{ mode: "Plantilla" as const, body: "Ensayo" }],
    next: new Date(t).toISOString(),
    interval: 60,
  },
};
function prepare() {
  const db: Registry = { version: 0, items: [], runs: [] };
  const ref = {
    ...changeRegistry(db, { op: "save", item: flow }, t - 1000).item!,
  };
  return { db, ref };
}
test("La entrega repetida conserva una misma reserva tras desconexión", () => {
  const { db, ref } = prepare();
  expect(reserve(db, t - 1)).toBeFalsy();
  expect(reserve(db, t + 7800000)).toBeTruthy();
  const restored: Registry = JSON.parse(JSON.stringify(db));
  expect(reserve(restored, t + 7800010)).toBeFalsy();
  expect(restored.pending?.id).toBe(db.pending!.id);
  expect(restored.runs).toHaveLength(1);
  expect(restored.items[0].data.next).toBe("2027-01-15T06:00:00.000Z");
  expect(() => changeRegistry(restored, { op: "remove", ref }, t)).toThrow(
    "cambió",
  );
  const confirmation = {
    op: "finish" as const,
    id: restored.pending!.id,
    started: new Date(t).toISOString(),
    status: "Completado" as const,
    detail: "OK",
  };
  expect(finish(restored, confirmation)).toBeTruthy();
  expect(finish(restored, confirmation)).toBeFalsy();
  expect(reserve(restored, t + 7800050)).toBeFalsy();
  expect(earliest(restored)).toBe(t + 10800000);
});
test("Cancelar o eliminar antes de reservar evita el envío", () => {
  const { db, ref } = prepare();
  const changed = changeRegistry(
    db,
    {
      op: "save",
      item: { ...flow, data: { ...flow.data, next: undefined } },
      ref,
    },
    t - 1,
  ).item!;
  expect(reserve(db, t + 1)).toBeFalsy();
  changeRegistry(db, { op: "remove", ref: changed }, t);
  expect(db.items).toHaveLength(0);
  expect(reserve(db, t + 2)).toBeFalsy();
});
test("Una ejecución inmediata mantiene el turno programado", () => {
  const { db, ref } = prepare();
  changeRegistry(
    db,
    {
      op: "save",
      ref,
      item: {
        ...flow,
        data: { ...flow.data, immediate: new Date(t - 5000).toISOString() },
      },
    },
    t - 6000,
  );
  expect(reserve(db, t - 2000)).toBeTruthy();
  expect(db.items[0].data.next).toBe(flow.data.next);
  expect(db.items[0].data.immediate).toBeUndefined();
  expect(db.runs).toHaveLength(1);
});
test("El canal de sincronización rechaza la contraseña de usuario", async ({
  request,
}) => {
  expect(
    (
      await request.post("/api/automation/sync", { data: { op: "poll" } })
    ).status(),
  ).toBe(403);
});
