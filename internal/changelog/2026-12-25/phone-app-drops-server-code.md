# The phone app no longer carries server code

## Before
- The Android release failed: the app was over its size limit by about 1 KB, after a day of new features.
- Both apps also loaded the server's database table definitions and automation prompts, which they never use.

## After
- The apps load only the parts of the backend they use. The size limit is unchanged.
