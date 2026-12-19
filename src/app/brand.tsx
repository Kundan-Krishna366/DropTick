import Image from "next/image";

export default function Brand() {
  return (
    <h1 className="font-pixel text-[32px] leading-none font-normal tracking-normal">
      <Image src="/droptick.svg" alt="" width={36} height={36} />
      DropTick
    </h1>
  );
}
