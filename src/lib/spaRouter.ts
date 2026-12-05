export type TabChangeListener<T extends string> = (tab: T, stackDepth: number) => void;

export class KisahSpaRouter<T extends string> {
  private currentTab: T;
  private historyStack: T[];
  private listeners: Set<TabChangeListener<T>> = new Set();
  private storageKey: string;
  private boundPopState: (event: PopStateEvent) => void;

  constructor(initialTab: T, storageKey = "kisah_active_tab") {
    this.currentTab = initialTab;
    this.historyStack = [initialTab];
    this.storageKey = storageKey;
    this.boundPopState = this.handlePopState.bind(this);
  }

  public mount(): void {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      const queryTab = url.searchParams.get("tab") as T | null;
      if (queryTab) {
        this.currentTab = queryTab;
        this.historyStack = [queryTab];
      }
      window.history.replaceState(
        { kisahTab: this.currentTab, kisahKey: this.storageKey },
        "",
        window.location.href
      );
      window.addEventListener("popstate", this.boundPopState);
    } catch {}
  }

  public unmount(): void {
    if (typeof window === "undefined") return;
    window.removeEventListener("popstate", this.boundPopState);
    this.listeners.clear();
  }

  private handlePopState(event: PopStateEvent): void {
    const state = event.state as { kisahTab?: T; kisahKey?: string } | null;
    if (state && state.kisahKey === this.storageKey && state.kisahTab) {
      if (this.historyStack.length > 1) {
        this.historyStack.pop();
      }
      this.currentTab = state.kisahTab;
      this.notify();
      return;
    }

    if (this.historyStack.length > 1) {
      this.historyStack.pop();
      const prev = this.historyStack[this.historyStack.length - 1];
      this.currentTab = prev;
      this.notify();
    }
  }

  public navigate(nextTab: T): void {
    if (nextTab === this.currentTab) return;
    this.historyStack.push(nextTab);
    this.currentTab = nextTab;

    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", nextTab);
        window.history.pushState(
          { kisahTab: nextTab, kisahKey: this.storageKey },
          "",
          url.toString()
        );
      } catch {}
    }

    this.notify();
  }

  public back(): boolean {
    if (this.historyStack.length <= 1) return false;
    if (typeof window !== "undefined") {
      window.history.back();
      return true;
    }
    this.historyStack.pop();
    this.currentTab = this.historyStack[this.historyStack.length - 1];
    this.notify();
    return true;
  }

  public getTab(): T {
    return this.currentTab;
  }

  public canGoBack(): boolean {
    return this.historyStack.length > 1;
  }

  public subscribe(listener: TabChangeListener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((fn) => fn(this.currentTab, this.historyStack.length));
  }
}
