#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
# Pinned, self-contained GitHub Release installer. Does not use npm.
V=0.7.0-beta.6
TAG="foxy-v$V"
REPO=Darkhero766/Vibeguard
A="foxy-$V.tgz"
C="$A.sha256"
BASE="https://github.com/$REPO/releases/download/$TAG"
agent=auto; args=(); dry=false; yes=false
fail(){ printf 'Foxy: %s\n' "$1" >&2; exit 2; }
while (($#)); do
 case "$1" in
  --agent) (($#>1))||fail 'Missing agent'; agent="$2"; args+=(--agent "$2"); shift 2;;
  --cwd) (($#>1))||fail 'Missing path'; args+=(--cwd "$2"); shift 2;;
  --dry-run) dry=true; args+=(--dry-run); shift;;
  --yes) yes=true; args+=(--yes); shift;;
  --json) args+=(--json); shift;;
  --help|-h) echo 'curl -fsSL https://vibesane.app/install.sh | bash'; echo 'Options: --agent HOST --cwd PATH --dry-run --yes'; exit 0;;
  *) fail "Unknown option: $1";;
 esac
done
case "$agent" in auto|claude|codex|cursor|gemini|roo|copilot);; *) fail "Unsupported agent: $agent";; esac
for c in node git curl tar; do command -v "$c" >/dev/null 2>&1||fail "Install Node.js 24.15+, Git, curl and tar (missing $c)."; done
node -e 'let [a,b]=process.versions.node.split(".").map(Number);if(a<24||(a===24&&b<15))throw Error("Node.js 24.15+ required")'||fail 'Unsupported Node.js.'
[[ -n "${HOME:-}" && "$HOME" = /* ]]||fail 'HOME must be absolute.'
N="$(command -v node)"; H="$HOME/.local/share/foxy"; B="$HOME/.local/bin"
[[ "$H" = /* && "$B" = /* ]]||fail 'Install paths must be absolute.'
for p in "$H" "$H/releases" "$B"; do [[ ! -L "$p" ]]||fail "Refusing symlink: $p"; done
API="https://api.github.com/repos/$REPO/releases/tags/$TAG"
R="$(curl -fsSL --location --proto '=https' --proto-redir '=https' --tlsv1.2 -H 'Accept: application/vnd.github+json' "$API")"||fail "Foxy $V is not yet published as a GitHub prerelease."
D="$(FOXY_R="$R" FOXY_TAG="$TAG" FOXY_A="$A" FOXY_BASE="$BASE" node -e '
const r=JSON.parse(process.env.FOXY_R),a=r.assets?.find(x=>x.name===process.env.FOXY_A),c=r.assets?.find(x=>x.name===process.env.FOXY_C);
if(r.tag_name!==process.env.FOXY_TAG||r.draft!==false||r.prerelease!==true||!a||a.state!=="uploaded"||c.size<1||c.size>512||a.size<1KœÚ^™OŽMŸK˜œ›ÝÜÙ\—ÙÝÛ›ØYÝ\›OO\›ØÙ\ÜË™[‹‘“ÖWÐTÑJÈ‹ÈŠÜ›ØÙ\ÜË™[‹‘“ÖWÐ_K×œÚLMŽ–ØKYŒNW^ÍIË\Ý
K™YÙ\ÝˆŠJ]›ÝÈ\œ›ÜŠ•[\ÝYÜˆ[˜ÛÛ\]HÚ]Xˆ™[X\ÙHŠNÂ˜ÛÛœÛÛK›ÙÊK™YÙ\Ý
IÊHˆ˜Z[	ÑÚ]Xˆ™[X\ÙHY]Y]HÚXÚÈ˜Z[Y‰Â•H‰
ZÝ[\Y‰ÕTTŽ‹KÝ\KÙ›ÞK–ŠHŸ˜Z[	ÐØ[››ÝÜ™X]H[\Ü˜\žH\™XÝÜžK‰Â˜Ú[ÙÌ‰ŽÈ˜\	Ü›H\™ˆ‰‰ÈVU˜Ý\›YœÔÓK[ØØ][ÛˆK\›ÝÈ	ÏZÉÈK\›ÝË\™Y\ˆ	ÏZÉÈK]ÝŒKŒˆ‰TÑKÉHˆ[È‰ÉHŸ˜Z[	ÑÝÛ›ØY˜Z[Y‰Â–H‰
›ÙHYH	ØÛÛœÝœÏ\™\]Z\™J™œÈŠKÏ\™\]Z\™J˜Üž\ÈŠNØÛÛœÛÛK›ÙÊË˜Ü™X]R\Ú
œÚLMˆŠK\]JœËœ™XYš[TÞ[˜Ê›ØÙ\ÜË˜\™Ý–ÌWJJK™YÙ\Ý
š^ŠJIÈ‰ÉHŠHŸ˜Z[	ÐØ[››Ý\ÚXÚØYÙK‰Â–ÖÈœÚLMŽ‰ˆH‰ˆW_˜Z[	ÑÚ]XˆÒKLMˆ™\šYšXØ][Ûˆ˜Z[Y‰Â\ˆ]™ˆ‰ÉHˆˆ‰Û˜[Y\ÈŸ˜Z[	Ò[˜[YXÚØYÙH\˜Ú]™K‰Â\ˆ]ž™ˆ‰ÉHˆˆ‰Ù]Z[ÈŸ˜Z[	ÐØ[››Ý[œÜXÝ\˜Ú]™K‰Â››ÙHYH	Â˜ÛÛœÝœÏ\™\]Z\™J™œÈŠKYœËœ™XYš[TÞ[˜Ê›ØÙ\ÜË˜\™Ý–ÌWK]ŽŠKš[J
KœÜ]
××‹ÊKYœËœ™XYš[TÞ[˜Ê›ØÙ\ÜË˜\™Ý–Ì—K]ŽŠKš[J
KœÜ]
××‹ÊNÂšYŠ‹›[™ÝOOLÌß›[™ÝOOLÌÊ]›ÝÈ\œ›ÜŠ•[™^XÝYXÚØYÙHš[HÛÝ[ŠNÂ™›ÜŠ]OLÚO‹›[™ÝÚJÊÊ^ØÛÛœÝ[–ÚWKœ™\XÙJ×ÉËˆŠNÚYŠ\œÝ\ÕÚ]
œXÚØYÙKÈŠ_š[˜ÛY\Ê—Š_œÜ]
‹ÈŠKœÛÛYJOˆ^OOH‹ˆŸOOH‹‹ˆŠ_VÈ‹H‹™—Kš[˜ÛY\ÊÚWVÌJJ]›ÝÈ\œ›ÜŠ•[œØY™H\˜Ú]™H[žHŠ_B™›ÜŠÛÛœÝˆÙˆÈœXÚØYÙKÜXÚØYÙKšœÛÛˆ‹œXÚØYÙKÓPÑS”ÑH‹œXÚØYÙKÓ“ÕPÑH‹œXÚØYÙKÕT‘ÔT•WÓ“ÕPÑTË‹œXÚØYÙKÜØÜš\ËÝšX™\Ø[™K›ZœÈ‹œXÚØYÙKÜØÜš\ËØYÙ[ÚY[[XÜ\Ý[Ë›ZœÈ‹œXÚØYÙKÙ\ÝØYÙ[ÚY[›ZœÈ—JZYŠ[‹š[˜ÛY\ÊŠJ]›ÝÈ\œ›ÜŠ“Z\ÜÚ[™ÈŠÙŠIÈ‰Û˜[Y\Èˆ‰Ù]Z[ÈŸ˜Z[	Ð\˜Ú]™HØY™]H˜[Y][Ûˆ˜Z[Y‰Â›ZÙ\ˆ‰Ý[œXÚÈŽÈ\ˆ^™ˆ‰ÉHˆPÈ‰Ý[œXÚÈŸ˜Z[	Ñ^˜XÝ[Ûˆ˜Z[Y‰Â”H‰Ý[œXÚËÜXÚØYÙHˆ“ÖWÕH‰ˆˆ›ÙHYH	Â˜ÛÛœÝœÏ\™\]Z\™J™œÈŠK\›ØÙ\ÜË™[‹”OR”ÓÓ‹œ\œÙJœËœ™XYš[TÞ[˜Ê
È‹ÜXÚØYÙKšœÛÛˆ‹]ŽŠJNÂšYŠK›˜[YHOOHšX™\Ø[™KÙ›ÞHŸK™\œÚ[ÛˆOO\›ØÙ\ÜË™[‹‘“ÖWÕŸK›XÙ[œÙHOOH\XÚKL‹ŒŸK™[™Ú[™\ÏË››ÙHOOHLŒMKŒŸK˜š[Ë™›ÞHOOH‹‹ÜØÜš\ËÝšX™\Ø[™K›ZœÈŠ]›ÝÈ\œ›ÜŠ”XÚØYÙHY[]KÛXÙ[œÙHZ\ÛX]ÚŠIß˜Z[	ÔXÚØYÙH™\šYšXØ][Ûˆ˜Z[Y‰Â›ZÙ\ˆ\‰Ü™[X\Ù\Èˆ‰ˆŽÈÚ[ÙÌ‰ˆ‰Ü™[X\Ù\Èˆ‰ˆŽÈTÕH‰Ü™[X\Ù\ËÉˆ‚šYˆÖÈYH‰TÕˆWNÈ[ˆÖÈY‰TÕˆ	‰ˆHS‰TÕˆW_˜Z[	Ñ^\Ý[™È™[X\ÙH][œØY™K‰ÂˆOH‰
›ÙHYH	ØÛÛœÝœÏ\™\]Z\™J™œÈŠNØÛÛœÛÛK›ÙÊ”ÓÓ‹œ\œÙJœËœ™XYš[TÞ[˜Ê›ØÙ\ÜË˜\™Ý–ÌWK]ŽŠJK™\œÚ[ÛŸˆŠIÈ‰TÕÜXÚØYÙKšœÛÛˆˆ‹Ù]‹Û[YJH‚ˆÖÈ‰HˆH‰ˆˆW_˜Z[	Ñ^\Ý[™È[œÝ[][Ûˆ™\œÚ[ÛˆZ\ÛX]Ú‰Â™[ÙH]ˆ‰ˆ‰TÕŽÈÚ[ÙTˆÛË\Þ‰TÕŽÈšBœÚ[J
^ÈØØ[H‰‹ÉHˆ[ˆYÈÖÈHS‰ˆˆW_˜Z[”™Y\Ú[™ÈÞ[[[šÈÛÛ[X[™	ˆŽÈYˆÖÈYH‰ˆˆWI‰ˆYÜ™\\H	×ˆÈ“ÖWÓPSQÑQÕŒI	È‰ˆŽÝ[ˆ˜Z[ÛÛ[X[™[™XYH^\ÝÎˆ	ˆŽÙšBˆš[ˆ]ˆ[ˆ	É\IÈ‰ˆŽÈš[ˆ]ˆY	É\IÈ‰TÕŽÈH‰
ZÝ[\‰‹Ë™›ÞK–ŠH‚ˆš[ˆ	ÈÈKØš[‹ÜÚˆÈ“ÖWÓPSQÑQÕŒW“I\×‘I\×™^XÈ‰ˆˆ‰É\Èˆ‰—‰È‰[ˆˆ‰Yˆ‰ˆˆˆ‰ŽÈÚ[ÙÌ‰ŽÈ]ˆYˆ‰ˆ‰ˆŽÈBœÚ[H›ÞHØÜš\ËÝšX™\Ø[™K›ZœÂœÚ[HšX™\Ø[™HØÜš\ËÝšX™\Ø[™K›ZœÂœÚ[HšX™\Ø[™K[XÜØÜš\ËØYÙ[ÚY[[XÜ\Ý[Ë›ZœÂœÚ[HšX™\Ø[™KXÝ\œÛÜ‹\ÝÜØÜš\ËØYÙ[ÚY[XÝ\œÛÜ‹\ÝÜ›ZœÂœš[ˆ	Ñ›ÞH	\È[œÝ[YÈ™\šYšYYÒKLMˆ	\×‰È‰ˆˆ‰‚šYˆÖÈŽ‰UˆˆOH
ˆŽ‰ŽˆŠˆWNÝ[ˆXÚÈYÈUˆ^ÜUW‰Ž—	UˆŽÙšBšYˆÖÈ‰žHˆHYH‰Y\ÈˆHYHWNÝ[ˆ‰‹Ù›ÞHˆ[œÝ[‰Ø\™ÜÖÐ_H‚™[ÙHÖÈ\ˆÙ]‹ÝH	‰ˆ]ÈÙ]‹ÝHW_˜Z[’[œÝ[Yˆ[ˆ	É‹Ù›ÞH[œÝ[KXYÙ[	YÙ[	È[ˆH\›Z[˜[È\›Ý™HÙ]\ˆ‚ˆ‰‹Ù›ÞHˆ[œÝ[‰Ø\™ÜÖÐ_HˆÙ]‹ÝB™šB