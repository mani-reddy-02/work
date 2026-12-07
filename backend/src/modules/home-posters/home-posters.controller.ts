import { Request, Response } from 'express';
import { prisma } from '../../config/prisma';

function isSafePosterUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const getAdminPosters = async (req: Request, res: Response) => {
  try {
    const { module = 'HOME' } = req.query;
    const posters = await prisma.homePagePoster.findMany({
      where: { module: String(module) },
      orderBy: { displayOrder: 'asc' }
    });
    res.json({ success: true, data: posters });
  } catch (error) {
    console.error('Error fetching admin posters:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const getPublicPosters = async (req: Request, res: Response) => {
  try {
    const { module = 'HOME' } = req.query;
    const posters = await prisma.homePagePoster.findMany({
      where: { isActive: true, module: String(module) },
      orderBy: { displayOrder: 'asc' }
    });
    res.json({ success: true, data: posters });
  } catch (error) {
    console.error('Error fetching public posters:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const createPoster = async (req: Request, res: Response) => {
  try {
    const { imageUrl, buttonAction, isActive, module = 'HOME', position = 'HERO_BANNER', title, description, buttonText, displayOrder } = req.body;

    if (imageUrl && !isSafePosterUrl(imageUrl)) {
      return res.status(400).json({ success: false, message: 'Invalid poster image URL' });
    }
    if (buttonAction && !isSafePosterUrl(buttonAction)) {
      return res.status(400).json({ success: false, message: 'Invalid button action URL' });
    }

    const count = await prisma.homePagePoster.count({ where: { module: String(module).slice(0, 40), position: String(position).slice(0, 40) } });
    
    const newPoster = await prisma.homePagePoster.create({
      data: {
        imageUrl: typeof imageUrl === 'string' ? imageUrl.trim() : '',
        buttonAction: typeof buttonAction === 'string' ? buttonAction.trim() : '',
        title: typeof title === 'string' ? title.trim().slice(0, 120) || null : null,
        description: typeof description === 'string' ? description.trim().slice(0, 500) || null : null,
        buttonText: typeof buttonText === 'string' ? buttonText.trim().slice(0, 60) || null : null,
        isActive: isActive !== undefined ? Boolean(isActive) : true,
        isDefault: false,
        module: String(module).slice(0, 40),
        position: String(position).slice(0, 40),
        displayOrder: displayOrder !== undefined && Number.isInteger(Number(displayOrder)) ? Number(displayOrder) : count + 1
      }
    });
    
    res.status(201).json({ success: true, data: newPoster });
  } catch (error) {
    console.error('Error creating poster:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updatePoster = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { imageUrl, buttonAction, isActive, position, title, description, buttonText, displayOrder } = req.body;
    
    const existing = await prisma.homePagePoster.findUnique({ where: { id: id as string } });
    if (!existing) return res.status(404).json({ success: false, message: 'Not found' });
    
    let updateData: any = {};
    if (isActive !== undefined) updateData.isActive = isActive;
    if (displayOrder !== undefined) updateData.displayOrder = displayOrder;
    
    if (!existing.isDefault) {
      if (imageUrl !== undefined) {
        if (imageUrl && !isSafePosterUrl(imageUrl)) {
          return res.status(400).json({ success: false, message: 'Invalid poster image URL' });
        }
        updateData.imageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
      }
      if (buttonAction !== undefined) {
        if (buttonAction && !isSafePosterUrl(buttonAction)) {
          return res.status(400).json({ success: false, message: 'Invalid button action URL' });
        }
        updateData.buttonAction = typeof buttonAction === 'string' ? buttonAction.trim() : '';
      }
      if (title !== undefined) updateData.title = typeof title === 'string' ? title.trim().slice(0, 120) || null : null;
      if (description !== undefined) updateData.description = typeof description === 'string' ? description.trim().slice(0, 500) || null : null;
      if (buttonText !== undefined) updateData.buttonText = typeof buttonText === 'string' ? buttonText.trim().slice(0, 60) || null : null;
      if (position !== undefined) updateData.position = String(position).slice(0, 40);
    }
    
    const updated = await prisma.homePagePoster.update({
      where: { id: id as string },
      data: updateData
    });
    
    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error updating poster:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const updatePosterStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;
    
    const updated = await prisma.homePagePoster.update({
      where: { id: id as string },
      data: { isActive }
    });
    
    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error updating poster status:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const deletePoster = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const existing = await prisma.homePagePoster.findUnique({ where: { id: id as string } });
    if (!existing) return res.status(404).json({ success: false, message: 'Not found' });
    
    if (existing.isDefault) {
      return res.status(403).json({ success: false, message: 'Cannot delete default posters' });
    }
    
    await prisma.homePagePoster.delete({ where: { id: id as string } });
    
    res.json({ success: true, message: 'Poster deleted' });
  } catch (error) {
    console.error('Error deleting poster:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const reorderPosters = async (req: Request, res: Response) => {
  try {
    const { items } = req.body; // Array of { id, displayOrder }
    
    // Process sequentially or use transaction
    for (const item of items) {
      if (item.id && typeof item.displayOrder === 'number') {
        await prisma.homePagePoster.update({
          where: { id: item.id as string },
          data: { displayOrder: item.displayOrder }
        });
      }
    }
    
    res.json({ success: true, message: 'Posters reordered' });
  } catch (error) {
    console.error('Error reordering posters:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
