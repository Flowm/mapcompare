// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { type App, createApp, defineComponent, h, nextTick, ref } from "vue";

const toast = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("@nuxt/ui/composables/useToast", () => ({ useToast: () => toast }));

import { lazy } from "./lazy";

const Dialog = defineComponent({ props: { open: Boolean }, render: () => h("p", "the dialog") });
const settle = () => new Promise((resolve) => setTimeout(resolve));

let app: App | undefined;
/** Mounts a stand-in the way a dialog is: it stays, and `open` says whether it shows. */
function mount(load: () => Promise<{ default: typeof Dialog }>, initiallyOpen = true) {
  const StandIn = lazy(load);
  const open = ref(initiallyOpen);
  const root = document.createElement("div");
  app = createApp({ render: () => h(StandIn, { open: open.value, "onUpdate:open": (value: boolean) => void (open.value = value) }) });
  app.mount(root);
  return { root, open };
}

function press(key: string): boolean {
  const reached = vi.fn();
  window.addEventListener("keydown", reached);
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  window.removeEventListener("keydown", reached);
  return reached.mock.calls.length > 0;
}

describe("lazy", () => {
  afterEach(() => {
    app?.unmount();
    toast.add.mockClear();
  });

  it("says so when a dialog cannot be fetched, and fetches it again when it is next opened", async () => {
    const load = vi.fn<() => Promise<{ default: typeof Dialog }>>().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ default: Dialog });
    const { root, open } = mount(load);
    await settle();
    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ actions: [expect.objectContaining({ label: "Reload" })] }));
    expect(open.value).toBe(false);

    open.value = true;
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(root.textContent).toBe("the dialog");
  });

  it("gives a popover's keys back to the app when its content cannot be fetched", async () => {
    const StandIn = lazy(() => Promise.reject<{ default: typeof Dialog }>(new Error("offline")));
    app = createApp({ render: () => h(StandIn) });
    app.mount(document.createElement("div"));
    expect(press("g")).toBe(false);
    await settle();
    expect(press("g")).toBe(true);
  });

  it("mounts a dialog the first time it is opened, and leaves it mounted", async () => {
    const { root, open } = mount(() => Promise.resolve({ default: Dialog }), false);
    await settle();
    expect(root.textContent).toBe("");
    open.value = true;
    await settle();
    expect(root.textContent).toBe("the dialog");
    open.value = false;
    await settle();
    expect(root.textContent).toBe("the dialog");
  });

  it("keeps keys from the app's shortcuts until it is there to take them", async () => {
    const arrival = Promise.withResolvers<{ default: typeof Dialog }>();
    const { open } = mount(() => arrival.promise);
    expect(press("g")).toBe(false);
    expect(press("Tab")).toBe(true);
    press("Escape");
    await nextTick();
    expect(open.value).toBe(false);
    expect(press("g")).toBe(true);

    open.value = true;
    arrival.resolve({ default: Dialog });
    await settle();
    expect(press("g")).toBe(true);
  });
});
