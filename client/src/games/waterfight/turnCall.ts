/** "Your turn!": a chime for each new question, and the tab's title for as long as one is waiting. */
export class TurnCall {
  private last = "";
  private title = "";

  constructor(private chime: () => void, private tab: { title: string }) {}

  /** `mine` names the question I have to answer, or is "" when there is none. True when it is new. */
  see(mine: string): boolean {
    const fresh = !!mine && mine !== this.last;
    this.last = mine;
    if (fresh) this.chime();
    if (mine && !this.title) {
      this.title = this.tab.title;
      this.tab.title = "Your turn!";
    } else if (!mine) this.stop();
    return fresh;
  }
  stop(): void {
    if (this.title) this.tab.title = this.title;
    this.title = "";
  }
}
