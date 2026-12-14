import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";

dayjs.extend(relativeTime);

/** dayjs with `fromNow`, free of `@vvedantb/ui` so the phone bundle can import it. */
export default dayjs;
