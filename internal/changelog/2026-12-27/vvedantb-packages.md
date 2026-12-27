# `@vvedantb` package upgrade

## Before

- `@vvedantb/ui` 1.5.1, `@vvedantb/native-ui` 1.1.2 and `@vvedantb/server` 0.29.0.
- The kit drew its own icons with Tabler.

## After

- `@vvedantb/ui` `^2.0.3`, `@vvedantb/native-ui` `^1.8.0` and `@vvedantb/server` `^0.32.1`.
- Icons inside kit components on web and phone use the kit's new set. Icons that Eva passes in are still Tabler.
- Phone icon props that feed kit components are typed as Tabler's `Icon`.
- The preview comments bundle is rebuilt (337 of 340 KiB gzip).
