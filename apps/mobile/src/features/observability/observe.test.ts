import { expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  preferences: {} as { crashReportsEnabled?: boolean },
  buildEnabled: true,
  unreadable: false,
  configure: vi.fn(),
  dispatchEvents: vi.fn(async () => {}),
}));

vi.mock("expo-constants", () => ({
  default: {
    expoConfig: {
      extra: {
        relay: { url: "https://relay.example.test" },
        observability: {
          get crashReportingEnabled() {
            return state.buildEnabled;
          },
        },
      },
    },
  },
}));
vi.mock("expo-observe", () => ({
  Observe: {
    configure: state.configure,
    dispatchEvents: state.dispatchEvents,
  },
}));
vi.mock("../../persistence/imperative", () => ({
  loadPreferences: async () => {
    if (state.unreadable) throw new Error("unreadable test preferences");
    return state.preferences;
  },
}));

it.each([
  { enabled: undefined, build: true, unreadable: false },
  { enabled: false, build: true, unreadable: false },
  { enabled: true, build: true, unreadable: false },
  { enabled: true, build: false, unreadable: false },
  { enabled: true, build: true, unreadable: true },
])("gates crash upload independently at startup (%j)", async ({ enabled, build, unreadable }) => {
  vi.resetModules();
  vi.stubGlobal("__DEV__", true);
  state.preferences = enabled === undefined ? {} : { crashReportsEnabled: enabled };
  state.buildEnabled = build;
  state.unreadable = unreadable;
  state.configure.mockClear();
  state.dispatchEvents.mockClear();
  using _warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const observe = await import("./observe.ts");
    await vi.dynamicImportSettled();
    expect(state.configure).toHaveBeenNthCalledWith(1, { dispatchingEnabled: false });
    expect(state.configure).toHaveBeenLastCalledWith({
      dispatchingEnabled: enabled === true && build && !unreadable,
    });
    expect(state.dispatchEvents).not.toHaveBeenCalled();
    await observe.setCrashReportsEnabled(false);
    expect(state.configure).toHaveBeenLastCalledWith({ dispatchingEnabled: false });
    await observe.setCrashReportsEnabled(true);
    expect(state.configure).toHaveBeenLastCalledWith({ dispatchingEnabled: build });
  } finally {
    vi.unstubAllGlobals();
  }
});
