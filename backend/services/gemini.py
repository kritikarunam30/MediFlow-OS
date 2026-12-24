"""The only place that talks to Google Gemini: keys, timeouts, token counts and prices.

The Google library is imported inside the functions that use it. Loading it takes about half
of the start-up time, and the server should answer its first visitor before that.
"""

import json
import logging
import threading
import time
from dataclasses import dataclass

from pydantic import BaseModel

from config import config

logger = logging.getLogger(__name__)

MODEL = "gemini-3.5-flash-lite"
EMBEDDING_MODEL = "gemini-embedding-2"
EMBEDDING_SIZE = 768

# US dollars per million tokens on the paid tier, from ai.google.dev/gemini-api/docs/pricing
# (read 23 December 2026). Used for the spending cap even while the free tier is in use.
INPUT_PRICE, OUTPUT_PRICE, EMBEDDING_PRICE = 0.30, 2.50, 0.20

# One retry when Google itself has a short outage. Quota errors are not retried: they move to the next key.
HTTP_OPTIONS = {
    "timeout": 30_000,
    "retry_options": {"attempts": 2, "initial_delay": 1, "http_status_codes": [500, 502, 503, 504]},
}


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    embedding_tokens: int = 0

    def __add__(self, other: "Usage") -> "Usage":
        return Usage(
            self.input_tokens + other.input_tokens,
            self.output_tokens + other.output_tokens,
            self.embedding_tokens + other.embedding_tokens,
        )

    @property
    def cost_usd(self) -> float:
        return (
            self.input_tokens * INPUT_PRICE
            + self.output_tokens * OUTPUT_PRICE
            + self.embedding_tokens * EMBEDDING_PRICE
        ) / 1_000_000


def _usage(response) -> Usage:
    used = response.usage_metadata
    return Usage(
        input_tokens=(used and used.prompt_token_count) or 0,
        output_tokens=((used and used.candidates_token_count) or 0) + ((used and used.thoughts_token_count) or 0),
    )


class Gemini:
    def __init__(self):
        from google import genai

        self._clients = [genai.Client(api_key=key) for key in config.get_gemini_api_keys()]
        self._paused_until: dict[tuple[int, str], float] = {}

    def _call(self, kind: str, request):
        """Try each key in turn, resting any key that is out of quota or rejected."""
        last_error: Exception = RuntimeError("No Gemini key is available right now")
        for index, client in enumerate(self._clients):
            if time.time() < self._paused_until.get((index, kind), 0):
                continue
            try:
                return request(client)
            except Exception as error:
                last_error = error
                # Position only: key material must never reach the logs.
                logger.warning("Gemini key #%d failed: %s", index + 1, type(error).__name__)
                if getattr(error, "code", None) == 429:
                    self._paused_until[index, kind] = time.time() + 60
                elif "API_KEY_INVALID" in str(error):
                    self._paused_until[index, kind] = time.time() + 3600
        raise last_error

    def generate_json(self, prompt: str, *, system: str | None = None, schema: dict | None = None,
                      max_output_tokens: int = 4096) -> tuple[dict, Usage]:
        from google.genai import types

        response = self._call("generate", lambda client: client.models.generate_content(
            model=MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system,
                max_output_tokens=max_output_tokens,
                response_mime_type="application/json",
                response_schema=schema,
                http_options=HTTP_OPTIONS,
            ),
        ))
        text = response.text or ""
        return json.loads(text[text.find("{"): text.rfind("}") + 1]), _usage(response)

    def start_tool_chat(self, system: str, tools: dict[str, type[BaseModel]], request: str) -> "ToolChat":
        return ToolChat(self, system, tools, request)

    def embed(self, texts: list[str]) -> tuple[list[list[float]], Usage]:
        """One vector per text. Each text counts separately against the per-minute quota."""
        from google.genai import types

        response = self._call("embed", lambda client: client.models.embed_content(
            model=EMBEDDING_MODEL,
            contents=[types.Content(parts=[types.Part(text=text)]) for text in texts],
            config=types.EmbedContentConfig(
                output_dimensionality=EMBEDDING_SIZE, http_options=HTTP_OPTIONS
            ),
        ))
        vectors = [item.values for item in response.embeddings]
        if len(vectors) != len(texts):
            raise ValueError("Gemini returned a different number of vectors than texts")
        # The API reports no token count for embeddings, so estimate four characters per token.
        return vectors, Usage(embedding_tokens=sum(len(text) for text in texts) // 4)


class ToolChat:
    """A conversation in which the model may only call the given tools.

    The caller runs the tools and passes the results back, so it stays in control of every step.
    """

    def __init__(self, gemini: Gemini, system: str, tools: dict[str, type[BaseModel]], request: str):
        from google.genai import types

        self._gemini = gemini
        self._history = [types.Content(role="user", parts=[types.Part(text=request)])]
        self._config = types.GenerateContentConfig(
            system_instruction=system,
            max_output_tokens=1024,
            tools=[types.Tool(function_declarations=[
                types.FunctionDeclaration(
                    name=name, description=args.__doc__, parameters_json_schema=args.model_json_schema()
                ) for name, args in tools.items()
            ])],
            tool_config=types.ToolConfig(function_calling_config=types.FunctionCallingConfig(mode="ANY")),
            # The SDK must never run a function by itself.
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            http_options=HTTP_OPTIONS,
        )

    def next(self, results: list[tuple[str, dict]] | None = None) -> tuple[list[tuple[str, dict]], Usage]:
        """Send the results of the last calls, and return the calls the model wants next."""
        from google.genai import types

        if results:
            self._history.append(types.Content(role="user", parts=[
                types.Part.from_function_response(name=name, response=result) for name, result in results
            ]))
        response = self._gemini._call("generate", lambda client: client.models.generate_content(
            model=MODEL, contents=self._history, config=self._config
        ))
        calls = [(call.name or "", dict(call.args or {})) for call in response.function_calls or []]
        if calls:
            # Sent back unchanged: it holds signatures the model needs for its next turn.
            self._history.append(response.candidates[0].content)
        return calls, _usage(response)


_gemini: Gemini | None = None
_lock = threading.Lock()


def get_gemini() -> Gemini:
    global _gemini
    with _lock:
        if _gemini is None:
            _gemini = Gemini()
        return _gemini
