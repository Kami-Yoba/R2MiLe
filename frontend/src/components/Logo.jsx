const ICON = "https://customer-assets-gfyr7b9c.emergentagent.net/job_source-globally--1c3gxhkv/artifacts/22f5f4562745a1e9_R2MiLe%20icon%20%281%29.png";
const LOGO = "https://customer-assets-gfyr7b9c.emergentagent.net/job_source-globally--1c3gxhkv/artifacts/a1309a1375a8015d_R2MiLe%20%281%29.png";

export const Logo = ({ light = false, size = 32 }) => (
  <span className="inline-flex items-center gap-2" data-testid="brand-logo">
    {light ? (
      <>
        <span className="inline-flex items-center justify-center rounded-lg bg-white p-1"><img src={ICON} alt="" width={size} height={size} /></span>
        <span className="font-display text-xl font-semibold tracking-tight text-white">R2MiLe</span>
      </>
    ) : (
      <img src={LOGO} alt="R2MiLe" style={{ height: size + 6 }} className="w-auto" />
    )}
  </span>
);
