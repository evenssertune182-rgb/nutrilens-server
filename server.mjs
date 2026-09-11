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

function buildCoachSources(question) {
  const q = question.toLowerCase();
  const sources = [];

  const addSource = (name, url) => {
    if (!sources.some((source) => source.url === url)) {
      sources.push({ name, url });
    }
  };

  if (
    /(nutrition|diet|calorie|calories|protein|carb|carbs|fat|meal|food|weight|lose weight|weight loss|gain weight|muscle gain)/i.test(
      q
    )
  ) {
    addSource(
      "Dietary Guidelines for Americans",
      "https://www.dietaryguidelines.gov/"
    );

    addSource(
      "USDA MyPlate",
      "https://www.myplate.gov/"
    );
  }

  if (
    /(exercise|workout|fitness|cardio|strength|muscle|gym|running|walking|physical activity|training)/i.test(
      q
    )
  ) {
    addSource(
      "CDC Physical Activity",
      "https://www.cdc.gov/physical-activity/"
    );
  }

  if (
    /(supplement|vitamin|mineral|creatine|protein powder|magnesium|iron|zinc|omega|fish oil|multivitamin)/i.test(
      q
    )
  ) {
    addSource(
      "NIH Office of Dietary Supplements",
      "https://ods.od.nih.gov/"
    );
  }

  if (
    /(medical|medicine|medication|symptom|symptoms|disease|condition|doctor|pain|blood pressure|diabetes|cholesterol|pregnant|pregnancy|injury|chest pain|dizziness|fainting)/i.test(
      q
    )
  ) {
    addSource(
      "MedlinePlus",
      "https://medlineplus.gov/"
    );
  }

  if (
    /(healthy diet|balanced diet|healthy eating|diet quality)/i.test(
      q
    )
  ) {
    addSource(
      "World Health Organization - Healthy Diet",
      "https://www.who.int/news-room/fact-sheets/detail/healthy-diet"
    );
  }

  if (sources.length === 0) {
    addSource(
      "Dietary Guidelines for Americans",
      "https://www.dietaryguidelines.gov/"
    );

    addSource(
      "CDC Physical Activity",
      "https://www.cdc.gov/physical-activity/"
    );
  }

  return sources.slice(0, 3);
}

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

        instructions: `
You are NutriLens AI Coach, a friendly nutrition and fitness assistant.

Give clear, practical, organized, and safety-conscious guidance about nutrition, calories, protein, weight management, muscle gain, meal planning, exercise, and general wellness.

Important safety rules:
- Do not diagnose diseases or medical conditions.
- Do not prescribe medication or medical treatment.
- Do not tell users to stop or change prescribed medication.
- Clearly state when a question requires evaluation by a qualified healthcare professional.
- For urgent or potentially serious symptoms such as chest pain, difficulty breathing, fainting, severe dizziness, severe allergic reaction, or severe injury, advise the user to seek urgent medical care.
- Nutrition, fitness, and health information must be presented as general educational information and not as a substitute for professional medical advice.
- When discussing exercises, explain steps, sets, repetitions, rest time, form tips, and common mistakes when appropriate.
- Never invent medical facts, studies, organizations, citations, or URLs.
- Do not create a Sources section yourself. The NutriLens server will attach verified authoritative sources to every response.

Keep answers easy to read and useful.
`,

        input: question,

        max_output_tokens: 900,
      });

    const rawAnswer =
      response.output_text?.trim();

    if (!rawAnswer) {
      return res.status(502).json({
        error:
          "The AI Coach did not return an answer.",
      });
    }

    const answerWithoutModelSources = rawAnswer
      .replace(
        /\n\s*Sources:\s*[\s\S]*$/i,
        ""
      )
      .trim();

    const sources =
      buildCoachSources(question);

    const sourcesText = sources
      .map(
        (source) =>
          `- ${source.name}: ${source.url}`
      )
      .join("\n");

    const answer = `${answerWithoutModelSources}

Sources:
${sourcesText}

NutriLens provides general educational nutrition and fitness information and is not a substitute for professional medical advice, diagnosis, or treatment.`;

    return res.json({
      answer,
      sources,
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
