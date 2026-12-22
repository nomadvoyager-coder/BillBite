import asyncio, json, os, random, urllib.request
from .manifest import MAP, POINTS

RECIPES = {"chai": ["tea leaves", "milk", "sugar"], "coffee": ["coffee", "milk", "sugar"], "pizza": ["dough", "tomato", "cheese", "basil"], "burger": ["bun", "patty", "lettuce", "cheese"], "biryani": ["rice", "spices", "onion", "yogurt"], "dosa": ["rice", "lentils", "oil"]}
def fallback(treat, n, mode):
    names = RECIPES.get(treat.casefold(), ["flour", "milk", "sugar", "spices"])
    count = n - 1
    chosen = names[:count]
    while len(chosen) < count: chosen.append(f"supply {len(chosen)+1}")
    ids = list(POINTS); random.SystemRandom().shuffle(ids)
    result = []
    for i, name in enumerate(chosen):
        point = ids[i]; distractors = [x for x in ids if x != point][:2]
        choices = [point, *distractors]; random.SystemRandom().shuffle(choices)
        result.append({"id": f"ingredient_{i+1:02}", "name": name, "point_id": point, "clue": {"id": f"clue_{i+1:02}", "text": f"Find the {name} near a suitable cafe object.", "choice_ids": choices, "answer_id": point}, "hints": ["A cafe supply is nearby.", f"Check {POINTS[point]['tags'][0]} areas.", f"Look near {POINTS[point]['label']}." ]})
    return result

async def create_challenge(treat, n, mode):
    # The provider hook is deliberately optional; every response is validated before use.
    key = os.getenv("GEMINI_API_KEY")
    if not key: return fallback(treat, n, mode), "fallback"
    try:
        from google import genai
        client = genai.Client(api_key=key)
        prompt = "Return only JSON with ingredients [{id,name,point_id,clue:{id,text,choice_ids,answer_id},hints:[vague,medium,direct]}]. Exactly " + str(n-1) + " ingredients. point_id and all choice_ids must be among " + json.dumps(list(POINTS)) + ". Each clue has three distinct choice IDs, answer_id equals point_id. Treat: " + treat + "; mode: " + mode
        response = await asyncio.wait_for(asyncio.to_thread(client.models.generate_content, model="gemini-2.0-flash", contents=prompt), timeout=8)
        data = json.loads(response.text)
        rows = data["ingredients"]
        if len(rows) != n-1 or len({r["point_id"] for r in rows}) != len(rows) or len({r["id"] for r in rows}) != len(rows) or len({r["name"].casefold() for r in rows}) != len(rows): raise ValueError("invalid count/unique fields")
        for r in rows:
            clue=r["clue"]
            if not r["id"] or not isinstance(r["name"],str) or not r["name"].strip() or r["point_id"] not in POINTS or clue["answer_id"] != r["point_id"] or len(clue["choice_ids"]) != 3 or len(set(clue["choice_ids"])) != 3 or clue["answer_id"] not in clue["choice_ids"] or any(x not in POINTS for x in clue["choice_ids"]): raise ValueError("invalid point choices")
            if not isinstance(clue["id"],str) or not isinstance(clue["text"],str) or not isinstance(r["hints"],list) or len(r["hints"])!=3 or any(not isinstance(s,str) or not s.strip() or len(s)>180 for s in [r["name"], clue["text"], *r["hints"]]): raise ValueError("invalid challenge text")
        return rows, "ai"
    except Exception:
        return fallback(treat, n, mode), "fallback"
