
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  const apiKey = process.env.DIFY_API_KEY;

  if (!apiKey) {
    return res.status(500).json({
      error: 'DIFY_API_KEY is not configured in Vercel.'
    });
  }

  try {
    const {
      systemPrompt,
      userContent,
      userId
    } = req.body || {};

    if (!systemPrompt || !userContent) {
      return res.status(400).json({
        error: 'Missing AI prompt or user content.'
      });
    }

    const response = await fetch(
      'https://api.dify.ai/v1/completion-messages',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          inputs: {
            system_prompt: systemPrompt,
            user_content: userContent
          },
          response_mode: 'blocking',
          user: userId || 'policymind-user'
        })
      }
    );

    const result = await response.text();

    return res
      .status(response.status)
      .send(result);

  } catch (error) {
    return res.status(500).json({
      error: error.message || 'AI service failed.'
    });
  }
}
