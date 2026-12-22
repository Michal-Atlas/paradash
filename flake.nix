{
  description = "Paradash - a GM dashboard for Paranoia and other TTRPGs";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAllSystems (pkgs: {
        default = pkgs.buildNpmPackage {
          pname = "paradash";
          version = "0.1.0";
          src = pkgs.lib.fileset.toSource {
            root = ./.;
            fileset = pkgs.lib.fileset.unions [
              ./package.json
              ./package-lock.json
              ./index.html
              ./vite.config.ts
              ./svelte.config.js
              ./tsconfig.json
              ./src
              ./public
              ./tests
              ./docs # tests read docs/xml-format.md
            ];
          };
          nodejs = pkgs.nodejs_22;
          npmDepsHash = "sha256-RIzKjcI3+di10YkGQwEsAWvrvCWaJYK7p5R6HQUtEpY=";
          # Base path the site is served under (GitHub Pages project site).
          env.PARADASH_BASE = "/paradash/";
          doCheck = true;
          checkPhase = ''
            runHook preCheck
            npm test
            runHook postCheck
          '';
          installPhase = ''
            runHook preInstall
            cp -r dist $out
            runHook postInstall
          '';
        };
      });

      checks = forAllSystems (pkgs: {
        site = self.packages.${pkgs.system}.default;
      });

      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [ pkgs.nodejs_22 ];
        };
      });

      formatter = forAllSystems (pkgs: pkgs.nixfmt-rfc-style);
    };
}
