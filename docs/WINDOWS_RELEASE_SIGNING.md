# Windows signing for Sakhi

The Windows beta uses Authenticode to verify the publisher of the EXE, MSI, and installed app. GitHub Actions checks the signatures and timestamps before the candidate goes to the downloads website. Apple Developer ID credentials are only used for macOS.

## Microsoft Azure Artifact Signing

1. Check the Public Trust eligibility rules for the publisher's country and account type. If the publisher is eligible, create an Artifact Signing account, complete identity validation, and create a **Public Trust** certificate profile. [Microsoft setup and eligibility](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
2. In Microsoft Entra, register an application for GitHub Actions. Give its service principal the **Artifact Signing Certificate Profile Signer** role on the profile, then create a client secret for the application. [Microsoft signing roles](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-resources-roles)
3. Add the following values in [Sakhi-Island Actions variables](https://github.com/SuryaVignesh06/Sakhi-Island/settings/variables/actions).

   | Name | Value |
   | --- | --- |
   | `WIN_SIGNING_ENDPOINT` | The regional Artifact Signing endpoint |
   | `WIN_SIGNING_ACCOUNT` | The Artifact Signing account name |
   | `WIN_SIGNING_PROFILE` | The Public Trust certificate profile name |
   | `WIN_SIGNING_PUBLISHER` | The publisher common name shown on the certificate |

4. Add the following values in [Sakhi-Island Actions secrets](https://github.com/SuryaVignesh06/Sakhi-Island/settings/secrets/actions).

   | Name | Value |
   | --- | --- |
   | `AZURE_TENANT_ID` | The Entra directory (tenant) ID |
   | `AZURE_CLIENT_ID` | The application (client) ID |
   | `AZURE_CLIENT_SECRET` | The value of the client secret |

## Certificate authority signing

If Azure Public Trust eligibility limits apply, choose a public code-signing certificate authority that supports your publisher identity and CI. If you already have a trusted certificate approved for PFX-based signing, put the base64-encoded PFX in the `WIN_CSC_LINK` Actions secret and its password in `WIN_CSC_KEY_PASSWORD`. Cloud-managed certificates and hardware tokens use their provider's signing integration. [Electron Builder Windows signing](https://www.electron.build/v26/docs/features/code-signing/code-signing-win/)

## Verify and publish

Run the [Desktop release workflow](https://github.com/SuryaVignesh06/Sakhi-Island/actions/workflows/desktop-release.yml) on `main` with `windows_only` and `require_trusted_installers` enabled. Use `create_draft` when the tag needs a new draft. If a candidate draft already exists, use the signed workflow artifacts to refresh its Windows EXE, MSI and SHA-256 checksums together. Verify the draft's source commit and replace the website's Windows preview links after the signed release is public.

Windows can still show SmartScreen on initial direct downloads while a signed build establishes reputation. [Microsoft SmartScreen guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
