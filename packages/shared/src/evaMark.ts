/**
 * Eva's mark: the four-point star from the UI kit (`IconEva` in `@vvedantb/ui/brand`
 * and `@vvedantb/native-ui/brand`), drawn in one colour.
 *
 * Single source of truth for the geometry the kit components cannot serve: the
 * favicon data URI, `LogoMark`, the Manager Ave disc and the mobile Ave disc.
 * The two static files in apps/web/public (`icon.svg`, `favicon.svg`) mirror
 * these numbers by hand — edit them alongside anything here.
 */
/** Star outline in the kit's 1024 grid (`APP_MARKS.eva`). Fill only. */
export const EVA_STAR_PATH =
  "M232 512Q450 450 512 232Q574 450 792 512Q574 574 512 792Q450 574 232 512Z";
/** Kit's square frame around the star (`APP_MARK_VIEWBOX.eva`). */
export const EVA_STAR_VIEWBOX = "197.5 197.5 629 629";
/** Centre of the star in the 1024 grid. */
export const EVA_STAR_CENTRE = 512;
/** Star ink colour on light surfaces (the favicon and app icon disc are light). */
export const EVA_STAR_INK = "#17181A";
/**
 * Places the star at the centre of a 512 disc canvas. 0.7 puts the tips at
 * about 0.77 of the disc radius, which keeps the thin waist legible at 16 px.
 */
export const EVA_DISC_STAR_SCALE = 0.7;
export const EVA_DISC_STAR_TRANSFORM = `translate(256 256) scale(${EVA_DISC_STAR_SCALE}) translate(-${EVA_STAR_CENTRE} -${EVA_STAR_CENTRE})`;
