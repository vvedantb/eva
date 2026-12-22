# Catch slower Android releases before publication

- The signed build now warns above 25% and blocks publication above 50% over the 194-second reference measured for Eva 0.1.434.
- CI exercises the timing, size, font and architecture checks with small APK fixtures. The reference stays fixed until explicitly updated.
