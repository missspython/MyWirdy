import { Router, type IRouter } from "express";
import { checkQuranFoundationPrelive } from "../lib/quran-foundation";

const router: IRouter = Router();

router.get("/quran-foundation/prelive-check", async (req, res): Promise<void> => {
  if (process.env.NODE_ENV !== "development") {
    res.status(404).json({ error: "This verification endpoint is available only in development." });
    return;
  }

  try {
    const result = await checkQuranFoundationPrelive();
    res.json(result);
  } catch (error) {
    req.log.warn(
      {
        stage: "Quran Foundation pre-live verification",
        errorType: error instanceof Error ? error.name : typeof error,
      },
      "Pre-live verification could not be configured.",
    );
    res.status(503).json({ error: "Pre-live verification is not configured on the API server." });
  }
});

export default router;
