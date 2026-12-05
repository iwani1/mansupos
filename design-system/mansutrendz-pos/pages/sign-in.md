# Page override: Sign-in family

> Applies to the screens shown before the workspace: boot (`BootScreen`), sign in (`SignInScreen`) and the forced password change (`SetPasswordScreen`), all in `src/AuthScreens.jsx`, styled by `src/auth.css` (root class `auth-screen ds`). Everything not listed here follows MASTER.md "Sign-in" and "Forms". App.jsx keeps all sign-in, demo, password and install logic; these components only render.

## Structure

1. Brand row: magenta "M" mark (platform shops: the business initial), `MANSU`**TRENDZGH** wordmark and "Retail POS" (platform shops: the business name and "Mansu POS").
2. Panel:
   - Boot: spinner "Opening your workspace…", or the error notice with a secondary "Try again" that reloads. Visually hidden h1 "MANSUTRENDZGH Retail POS".
   - Sign in: h1 "Open your register." ("View live products." when read-only), lead by mode, then the read-only warning, the owner-setup notice and the sign-in error. Demo: one primary "Open demo workspace". Other modes: Username, Password (with reveal), primary "Sign in". "Install app" (secondary) when the browser offers it.
   - Set password: h1 "Set your password", lead, Temporary password and New password (both with reveal; hint "At least 12 characters."), primary "Set password", quiet "Sign out".
3. Footnote under the sign-in panel: shield icon + "No username or password. Enters as Demo Owner." in demo, lock icon + "Named accounts. Secure, eight-hour sessions." otherwise.

## Behaviour notes

- Sign out on the password screen is new: it calls the existing `logout`, so a person given the wrong temporary password is no longer stuck on this screen.
- The reveal button is labelled "Show" / "Hide" so `getByLabel('Password')` still finds only the input.
- Input limits are unchanged: only New password has `minLength` 12 and `maxLength` 256.

## Removed

The dark editorial panel ("Your shop. Your people. One clear workspace."), the uppercase eyebrows, serif headings, the black primary button, the top rule on the form and the rise/scale entrance animations.
