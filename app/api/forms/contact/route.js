import { handleEnquiry } from '@/lib/enquiry';

export async function POST(request) {
  return handleEnquiry(request, 'contact');
}
