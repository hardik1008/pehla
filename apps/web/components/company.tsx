/** Who runs this and whom to complain to. Indian e-commerce and privacy rules expect both, so launch-check looks for them. */
const e = process.env;
export const Draft = () => e.LEGAL_REVIEWED === "yes" ? null : <p className="note">This is a draft. A lawyer needs to review it before launch.</p>;
export const Company = () => !e.COMPANY_NAME ? null : <><h2>Who we are</h2><p>Cashvapas is run by {e.COMPANY_NAME}{e.COMPANY_ADDRESS && `, ${e.COMPANY_ADDRESS}`}.</p>
  {e.GRIEVANCE_NAME && e.GRIEVANCE_EMAIL && <p>Grievance officer: {e.GRIEVANCE_NAME}, <a href={`mailto:${e.GRIEVANCE_EMAIL}`}>{e.GRIEVANCE_EMAIL}</a>. Write to them if our help team hasn’t solved your problem.</p>}</>;
