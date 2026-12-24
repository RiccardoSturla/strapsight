import type { Export } from "./pages/ExportPage";
import type { Shelf } from "./shelf";
import type { Config, NotCalculable, Report, Settings } from "./types";

export type Answer = Report | NotCalculable;

/** Where the analysis runs. The interface is the same for all of them. */
export interface Backend {
  /** Python runs inside the browser, and there is no server. */
  inBrowser: boolean;
  config(): Promise<Config>;
  /** Resolves when the first analysis can start at once. */
  ready(): Promise<unknown>;
  demo(settings: Settings): Promise<Answer>;
  analyse(settings: Settings, source: Export): Promise<Answer>;
  /** Where one export can be kept between visits. Missing if nothing is ever stored. */
  shelf?: Shelf & {
    /** The part of an export that the analysis reads, without a password. */
    condense(source: Export): Promise<File>;
  };
}
