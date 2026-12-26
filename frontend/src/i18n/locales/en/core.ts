import publicTransit from "./publicTransit";
import common from "./common";
import landing from "./landing";
import sharedMisc from "./sharedMisc";

export default { ...common, ...landing, ...publicTransit, ...sharedMisc };
