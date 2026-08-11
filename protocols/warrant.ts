import { defineAbiProtocol } from "@/lib/protocol-registry";
import warrantEscrowAbi from "./abis/warrant-escrow.json";

// Bonded execution: an agent posts a USDC bond and commits to the on-chain
// post-condition its action must produce. An independent read at a pinned block
// decides. Held, the bond returns minus fee; violated, it is seized in full to
// the beneficiary and the verdict is written to the ERC-8004 Reputation
// Registry.
//
// Base Sepolia only, on purpose
// -----------------------------
// The escrow has had no external audit, so there is no mainnet deployment to
// point at and this entry does not invent one. The token is Circle's real
// Base Sepolia USDC (FiatTokenV2_2), not a mock: it supports
// receiveWithAuthorization natively with the typehash the escrow expects.
//
// Why this ABI is trimmed
// -----------------------
// `deriveActionsFromAbi` turns every function in the ABI into an action, so the
// ABI shipped here IS the action list. `protocols/abis/warrant-escrow.json`
// therefore carries eight functions out of twenty. What is left out, and why:
//
//   open(...)          The EIP-3009 nonce is the terms hash, so the funding
//                      authorization has to be signed by the agent over the
//                      exact terms being committed. That is a signature step,
//                      not a form: no arrangement of ABI inputs can produce it,
//                      and offering it as a generic write would produce
//                      transactions the contract rejects with TermsMismatch.
//   honor / slash      Settler-only, and the settler is an off-chain service
//                      that reads the chain at a pinned block. A workflow
//                      calling either would be asserting a verdict it did not
//                      compute.
//   setFeeBps          Owner-only administration. Nothing a workflow author
//   setOpener          should reach for, and everything an accidental click
//   setSettler         could break.
//   warrants(id)       Raw mapping getter, identical in effect to getWarrant.
//   MIN/MAX_DURATION   Deploy-time constants. Real, and not worth a node each.
//   MAX_FEE_BPS
//   owner()
//
// The one write that survives is `reclaim`, and it is the one that fits this
// platform. It is permissionless after expiry by design, so a failing settler
// can never hold a bond hostage - which makes "sweep the warrants that expired"
// a scheduled keeper job with no privileged key, which is what KeeperHub is
// for.
export default defineAbiProtocol({
  name: "Warrant",
  slug: "warrant",
  description:
    "Bonded execution for onchain agents. Read a warrant's committed terms and status, recompute the terms hash a funding authorization must carry, and reclaim a bond permissionlessly once the warrant has expired.",
  website: "https://warrant.fyra.fun",
  icon: "/protocols/warrant.png",

  contracts: {
    escrow: {
      label: "Warrant Escrow",
      abi: JSON.stringify(warrantEscrowAbi),
      addresses: {
        // Base Sepolia. One contract, no proxy, no upgrade path.
        "84532": "0x3ae9ad53686383c80889F550065e810f72c2ff4e",
      },

      overrides: {
        getWarrant: {
          slug: "get-warrant",
          label: "Get Warrant",
          description:
            "Read a warrant's committed terms and its current status: Open, Honored, Slashed or Reclaimed.",
          docUrl: "https://github.com/4n0nn43x/warrant",
          inputs: {
            id: {
              label: "Warrant ID",
              helpTip:
                "bytes32, 0x followed by 64 hex characters. Derived from the agent address and the committed terms.",
            },
          },
        },

        termsHash: {
          slug: "terms-hash",
          label: "Compute Terms Hash",
          description:
            "Recompute the hash of a set of terms. A funding authorization must carry this value as its EIP-3009 nonce, so the same bytes that pay for the bond are the bytes that commit to the outcome. Pure function: it reads nothing and costs no gas.",
          docUrl: "https://github.com/4n0nn43x/warrant",
          inputs: {
            id: { label: "Warrant ID" },
            beneficiary: {
              label: "Beneficiary",
              helpTip:
                "Receives the full bond on a slash. The protocol takes nothing from a seizure.",
            },
            bond: { label: "Bond", decimals: 6 },
            conditionHash: {
              label: "Condition Hash",
              helpTip: "Hash of the post-condition the action must produce.",
            },
            actionHash: {
              label: "Action Hash",
              helpTip:
                "Hash over target, value, calldata, chain and registry reference.",
            },
            duration: {
              label: "Duration",
              helpTip: "Seconds until the warrant expires and becomes reclaimable.",
            },
          },
        },

        reclaim: {
          slug: "reclaim",
          label: "Reclaim Expired Bond",
          description:
            "Return an expired warrant's bond to its agent. Permissionless by design: after expiry anyone may call it, so a settler that stops running cannot strand a bond. Reverts while the warrant is still open.",
          docUrl: "https://github.com/4n0nn43x/warrant",
          inputs: {
            id: { label: "Warrant ID" },
          },
        },

        feeBps: {
          slug: "fee-bps",
          label: "Get Fee",
          description:
            "Protocol fee in basis points, taken only when a warrant is honored. A slash pays the protocol nothing, which is what keeps it from wanting one.",
        },

        token: {
          slug: "token",
          label: "Get Bond Token",
          description:
            "The ERC-20 every bond is denominated in. Fixed at deployment.",
        },

        totalLocked: {
          slug: "total-locked",
          label: "Get Total Locked",
          description:
            "Bond currently held across all open warrants.",
          outputs: {
            result: { label: "Total Locked", decimals: 6 },
          },
        },

        settler: {
          slug: "settler",
          label: "Get Settler",
          description:
            "The address allowed to honor or slash. The contract refuses to let it equal the opener, in the constructor and in both setters, so the party that opens a warrant can never be the party that judges it.",
        },

        opener: {
          slug: "opener",
          label: "Get Opener",
          description:
            "The address allowed to open warrants. Never equal to the settler.",
        },
      },

      events: {
        WarrantOpened: {
          slug: "warrant-opened",
          label: "Warrant Opened",
          description: "A bond was posted and terms committed.",
        },
        WarrantHonored: {
          slug: "warrant-honored",
          label: "Warrant Honored",
          description:
            "The post-condition held. Bond returned to the agent, minus fee.",
        },
        WarrantSlashed: {
          slug: "warrant-slashed",
          label: "Warrant Slashed",
          description:
            "The post-condition was violated. The whole bond went to the beneficiary, with the reason recorded in plain text.",
        },
        WarrantReclaimed: {
          slug: "warrant-reclaimed",
          label: "Warrant Reclaimed",
          description: "An expired warrant's bond was returned.",
        },
      },
    },
  },
});
