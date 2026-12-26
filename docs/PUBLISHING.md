# Publishing checklist

## Before GitHub push

```bash
npm install
npm test
npm run typecheck
npm run build
npm pack --dry-run
npm audit --omit=dev
```

## GitHub

Create a public repository named `gnmi-ts` without adding a README, licence or `.gitignore`, then run:

```bash
git init
git add .
git commit -m "Add TypeScript gNMI client"
git branch -M main
git remote add origin https://github.com/sushensanthush/gnmi-ts.git
git push -u origin main
```

Wait for GitHub Actions CI to pass on Node 20 and Node 22.

## npm

Check that the package name is still available immediately before publishing:

```bash
npm view gnmi-ts
```

If npm returns a 404, publish the first release:

```bash
npm login
npm publish --access public
```

After publishing, verify the package page and test installation in a clean folder:

```bash
mkdir gnmi-ts-check
cd gnmi-ts-check
npm init -y
npm install gnmi-ts
```

## After publishing

- Add the npm package link to the GitHub repository description.
- Add gnmi-ts to LinkedIn Projects and Featured.
- Add the package to the CV under Project Experience.
- Create a GitHub release for `v0.1.0`.
