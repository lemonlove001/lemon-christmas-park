export const winterInvitationId="letter.winter-invitation";

export function winterInvitationFrom(story) {
  const source=story.sourceText.split(/\r?\n\r?\n/);
  const start=source.indexOf("✦ CHRISTMAS INVITATION ✦");
  const end=source.indexOf("❄　✦　❄",start+1);
  if(start<0||end<=start+3||!source[start+1].startsWith("# "))throw new Error("RC2 邀請函段落不完整。");
  const signature=source.slice(end-2,end).map((text,index)=>index===0?text.replace(/^\*/,""):text.replace(/\*$/,""));
  const beforeBeat=story.interaction.beforeBeat;
  const startBeat=story.script.findIndex(beat=>beat.id===beforeBeat);
  const afterBeat=story.script.at(-1).id;
  if(startBeat<1||startBeat>=story.script.length-1)throw new Error("RC2 邀請函的演出位置無效。");
  return {
    id:winterInvitationId, beforeBeat,afterBeat,title:source[start],recipient:source[start+1].slice(2),
    paragraphs:source.slice(start+2,end-2),sender:signature.at(-1),signature,postscript:null,
    theme:{paper:"#fffaf0",ivory:"#f6e8d1",gold:"#ad8147",rose:"#a64f68",ink:"#55372d"},
    envelope:{label:"拆開冬日信封",hint:"輕觸信封，拆開冬日的秘密",ribbon:true},seal:{mark:"✦"}
  };
}
