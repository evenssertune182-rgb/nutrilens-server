import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import OpenAI from "openai";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);

if (!process.env.OPENAI_API_KEY) {
  console.error(
    "OPENAI_API_KEY not found in nutrilens-server/.env"
  );
  process.exit(1);
}

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY.trim(),
});

app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/", (_req, res) => {
  res.json({
    status: "NutriLens server is running.",
    routes: ["/analyze-food", "/ask-coach"],
  });
});

app.post("/analyze-food", async (req, res) => {
  try {
    const {
      imageBase64,
      mimeType = "image/jpeg",
    } = req.body ?? {};

    if (
      !imageBase64 ||
      typeof imageBase64 !== "string"
    ) {
      return res.status(400).json({
        error: "Image is required.",
      });
    }

    if (
      typeof mimeType !== "string" ||
      !mimeType.startsWith("image/")
    ) {
      return res.status(400).json({
        error: "Invalid image type.",
      });
    }

    const response =
      await openai.responses.create({
        model: "gpt-4.1-mini",
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text:
                  'Identify the food and estimate nutrition for one normal serving. Return ONLY valid JSON exactly like: {"name":"Chicken salad","calories":350,"protein":28,"carbs":12,"fat":18}. Do not include markdown or explanations.',
              },
              {
                type: "input_image",
                image_url: `data:${mimeType};base64,${imageBase64}`,
              },
            ],
          },
        ],
        max_output_tokens: 300,
      });

    const text = response.output_text?.trim();

    if (!text) {
      return res.status(502).json({
        error: "No food result was returned.",
      });
    }

    const cleaned = text
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    let result;

    try {
      result = JSON.parse(cleaned);
    } catch {
      return res.status(502).json({
        error:
          "The food result was not valid JSON.",
      });
    }

    return res.json({
      name:
        typeof result?.name === "string" &&
        result.name.trim()
          ? result.name.trim()
          : "Unknown food",

      calories: Math.max(
        0,
        Number(result?.calories) || 0
      ),

      protein: Math.max(
        0,
        Number(result?.protein) || 0
      ),

      carbs: Math.max(
        0,
        Number(result?.carbs) || 0
      ),

      fat: Math.max(
        0,
        Number(result?.fat) || 0
      ),
    });
  } catch (error) {
    console.error(
      "Analyze food error:",
      error
    );

    return res.status(500).json({
      error:
        "Unable to analyze this image.",
    });
  }
});

app.post("/ask-coach", async (req, res) => {
  try {
    const question =
      typeof req.body?.question === "string"
        ? req.body.question.trim()
        : "";

    if (!question) {
      return res.status(400).json({
        error: "A question is required.",
      });
    }

    if (question.length > 1000) {
      return res.status(400).json({
        error: "The question is too long.",
      });
    }

    const response =
      await openai.responses.create({
        model: "gpt-4.1-mini",

        instructions:
          "You are NutriLens AI Coach, a friendly premium fitness and nutrition assistant. Give clear, practical, organized, and safety-conscious guidance about nutrition, calories, protein, weight management, muscle gain, meal planning, and exercise. When discussing exercises, explain steps, sets, repetitions, rest time, form tips, and common mistakes. Do not diagnose medical conditions. Encourage the user to stop exercising and seek appropriate medical help if they experience sharp pain, dizziness, fainting, chest pain, or difficulty breathing. Keep answers easy to read.",

        input: question,

        max_output_tokens: 700,
      });

    const answer =
      response.output_text?.trim();

    if (!answer) {
      return res.status(502).json({
        error:
          "The AI Coach did not return an answer.",
      });
    }

    return res.json({
      answer,
    });
  } catch (error) {
    console.error(
      "AI Coach error:",
      error
    );

    return res.status(500).json({
      error:
        "The AI Coach could not respond.",
    });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(
    `NutriLens server running on http://localhost:${port}`
  );

  console.log(
    `Phone access: http://192.168.1.230:${port}`
  );
});